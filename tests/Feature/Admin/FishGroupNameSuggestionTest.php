<?php

use App\Models\Fish;
use App\Models\FishGroup;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

const NSG_STORE = '/admin/fish-groups/name-suggestions';
const NSG_DISMISS = '/admin/fish-groups/name-suggestion-dismissals';

function nsgUser(string $role): User
{
    return match ($role) {
        'admin' => User::factory()->admin()->create(),
        'editor' => User::factory()->lineEditor()->create(),
        'viewer' => User::factory()->lineViewer()->create(),
        'guest' => User::factory()->lineGuest()->create(),
    };
}

function nsgFish(string $name): Fish
{
    return Fish::factory()->create(['name' => $name]);
}

function nsgGroupIdOf(Fish $fish): ?int
{
    return DB::table('fish')->where('id', $fish->id)->value('fish_group_id');
}

function nsgPlace(Fish $fish, FishGroup $group): void
{
    DB::table('fish')->where('id', $fish->id)->update(['fish_group_id' => $group->id]);
}

/** @return array{0:list<array>,1:list<array>} 列表頁的 name_suggestions 與 dismissed_suggestions props */
function nsgProps($test): array
{
    $props = [];
    $test->get('/admin/fish-groups')->assertOk()
        ->assertInertia(function (Assert $page) use (&$props) {
            $props = $page->toArray()['props'];
        });

    return [$props['name_suggestions'], $props['dismissed_suggestions']];
}

/** 卡片的 [名稱, 條數]，方便比對固定值 */
function nsgCards(array $suggestions): array
{
    return array_map(fn ($s) => [$s['name'], $s['count']], $suggestions);
}

// ==================== AC 1：權限 ====================

it('forbids viewer and guest on the three routes without changing data', function (string $role) {
    $a = nsgFish('abc');
    $b = nsgFish('abc');
    DB::table('fish_group_name_dismissals')->insert(['id' => 5, 'name_key' => 'xyz', 'created_at' => now()]);

    $this->actingAs(nsgUser($role));

    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [$a->id, $b->id]])->assertForbidden();
    $this->post(NSG_DISMISS, ['name' => 'abc'])->assertForbidden();
    $this->delete(NSG_DISMISS.'/5')->assertForbidden();

    expect(FishGroup::count())->toBe(0)
        ->and(nsgGroupIdOf($a))->toBeNull()
        ->and(DB::table('fish_group_name_dismissals')->pluck('name_key')->all())->toBe(['xyz']);
})->with(['viewer', 'guest']);

it('redirects guests who are not logged in to login', function () {
    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [1, 2]])->assertRedirect('/login');
    $this->post(NSG_DISMISS, ['name' => 'abc'])->assertRedirect('/login');
    $this->delete(NSG_DISMISS.'/1')->assertRedirect('/login');
    expect(FishGroup::count())->toBe(0);
});

it('lets editor and admin see the suggestions and use the three routes', function (string $role) {
    $a = nsgFish('abc');
    $b = nsgFish('abc');
    $this->actingAs(nsgUser($role));

    [$cards] = nsgProps($this);
    expect(nsgCards($cards))->toBe([['abc', 2]]);

    $this->post(NSG_DISMISS, ['name' => 'abc'])->assertRedirect('/admin/fish-groups');
    [$cards, $dismissed] = nsgProps($this);
    expect($cards)->toBe([])->and(nsgCards($dismissed))->toBe([['abc', 2]]);

    $this->delete(NSG_DISMISS.'/'.$dismissed[0]['id'])->assertRedirect('/admin/fish-groups');
    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [$a->id, $b->id]])->assertRedirect('/admin/fish-groups');
    expect(FishGroup::where('name', 'abc')->count())->toBe(1);
})->with(['editor', 'admin']);

// ==================== AC 2：建議規則 ====================

it('suggests names that two or more ungrouped fish share, sorted by count then name', function () {
    foreach (['bbb', 'bbb', 'aaa', 'aaa', 'ccc', 'ccc', 'ccc', 'solo'] as $name) {
        nsgFish($name);
    }
    $this->actingAs(nsgUser('editor'));

    [$cards] = nsgProps($this);

    expect(nsgCards($cards))->toBe([['ccc', 3], ['aaa', 2], ['bbb', 2]]);
});

it('treats case and edge whitespace as the same name and keeps the first fish writing', function () {
    $first = nsgFish(' ABC ');
    nsgFish('abc');
    nsgFish('　abc　');
    $this->actingAs(nsgUser('editor'));

    [$cards] = nsgProps($this);

    expect(nsgCards($cards))->toBe([['ABC', 3]])
        ->and(array_column($cards[0]['fish'], 'id')[0])->toBe($first->id)
        ->and(array_keys($cards[0]['fish'][0]))->toEqualCanonicalizing(['id', 'name', 'image_url']);
});

it('splits fish names at the separator and lists a fish on every card it matches', function () {
    $both = nsgFish('abc、xyz');
    nsgFish('abc');
    nsgFish('xyz');
    $this->actingAs(nsgUser('editor'));

    [$cards] = nsgProps($this);

    expect(nsgCards($cards))->toBe([['abc', 2], ['xyz', 2]])
        ->and(array_column($cards[0]['fish'], 'id'))->toContain($both->id)
        ->and(array_column($cards[1]['fish'], 'id'))->toContain($both->id);
});

it('counts a fish once even when it repeats the same name, and ignores empty parts', function () {
    nsgFish('abc、abc');
    nsgFish('、 、');
    nsgFish('、 、');
    $this->actingAs(nsgUser('editor'));

    [$cards] = nsgProps($this);
    expect($cards)->toBe([]);

    nsgFish('abc');
    [$cards] = nsgProps($this);
    expect(nsgCards($cards))->toBe([['abc', 2]]);
});

it('does not suggest partial words, grouped fish, soft deleted fish or names that already have a group', function () {
    nsgFish('abc');
    nsgFish('abcx');
    nsgFish('abc def');

    nsgFish('grp');
    FishGroup::create(['name' => 'GRP']);
    nsgFish('del');
    nsgFish('del')->delete();

    $inGroup = FishGroup::create(['name' => 'other']);
    $x = nsgFish('abc');
    nsgPlace($x, $inGroup);
    $this->actingAs(nsgUser('editor'));

    [$cards] = nsgProps($this);

    expect($cards)->toBe([]);
});

it('shows the empty state data when nothing qualifies', function () {
    nsgFish('abc');
    $this->actingAs(nsgUser('editor'));

    [$cards, $dismissed] = nsgProps($this);

    expect($cards)->toBe([])->and($dismissed)->toBe([]);
});

// ==================== AC 3：開總稱並放入 ====================

it('creates the group and moves the checked fish into it', function () {
    $a = nsgFish('abc');
    $b = nsgFish('abc');
    $c = nsgFish('abc');
    $this->actingAs(nsgUser('editor'));

    $this->post(NSG_STORE, ['name' => ' abc ', 'fish_ids' => [$a->id, $c->id]])
        ->assertRedirect('/admin/fish-groups')
        ->assertSessionHas('success', '已新增總稱「abc」，放入 2 條魚')
        ->assertSessionHasNoErrors();

    $group = FishGroup::where('name', 'abc')->firstOrFail();
    expect(nsgGroupIdOf($a))->toBe($group->id)
        ->and(nsgGroupIdOf($c))->toBe($group->id)
        ->and(nsgGroupIdOf($b))->toBeNull();

    // 剩 1 條不再建議；新總稱出現在列表
    [$cards] = nsgProps($this);
    expect($cards)->toBe([]);
});

it('counts duplicate fish ids once', function () {
    $a = nsgFish('abc');
    nsgFish('abc');
    $this->actingAs(nsgUser('editor'));

    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [$a->id, $a->id, $a->id]])
        ->assertSessionHas('success', '已新增總稱「abc」，放入 1 條魚');
});

it('rejects empty or malformed requests without creating anything', function () {
    $this->actingAs(nsgUser('editor'));

    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => []])->assertSessionHasErrors(['fish_ids' => '請至少勾一條魚']);
    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => ['x']])->assertSessionHasErrors('fish_ids.0');
    $this->post(NSG_STORE, ['name' => '', 'fish_ids' => [1]])->assertSessionHasErrors(['name' => '請輸入總稱名稱']);
    $this->post(NSG_STORE, ['name' => '　', 'fish_ids' => [1]])->assertSessionHasErrors(['name' => '請輸入總稱名稱']);
    $this->post(NSG_STORE, ['name' => str_repeat('a', 51), 'fish_ids' => [1]])
        ->assertSessionHasErrors(['name' => '名稱不能超過 50 個字']);

    expect(FishGroup::count())->toBe(0);
});

it('skips fish that moved to another group, adds the rest and says so', function () {
    $a = nsgFish('abc');
    $b = nsgFish('abc');
    $c = nsgFish('abc');
    $other = FishGroup::create(['name' => 'other']);
    nsgPlace($b, $other);
    $this->actingAs(nsgUser('editor'));

    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [$a->id, $b->id, $c->id]])
        ->assertSessionHas('success', '已新增總稱「abc」，放入 2 條魚')
        ->assertSessionHasErrors(['skipped' => '這幾條已經在別的總稱，沒有加入：abc']);

    expect(nsgGroupIdOf($b))->toBe($other->id);
});

it('names deleted and missing fish in the skip message', function () {
    $a = nsgFish('abc');
    $soft = nsgFish('abc');
    $soft->delete();
    $hard = nsgFish('abc');
    DB::table('fish')->where('id', $hard->id)->delete();
    nsgFish('abc');
    $this->actingAs(nsgUser('editor'));

    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [$a->id, $soft->id, $hard->id, 9999]])
        ->assertSessionHas('success', '已新增總稱「abc」，放入 1 條魚')
        ->assertSessionHasErrors(['skipped' => "這幾條魚已不存在，沒有加入：abc、編號 {$hard->id}、編號 9999"]);
});

it('skips fish renamed after the page was opened', function () {
    $a = nsgFish('abc');
    $b = nsgFish('abc');
    DB::table('fish')->where('id', $b->id)->update(['name' => 'abcx']);
    $this->actingAs(nsgUser('editor'));

    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [$a->id, $b->id]])
        ->assertSessionHas('success', '已新增總稱「abc」，放入 1 條魚')
        ->assertSessionHasErrors(['skipped' => '這幾條已不符合建議（改名了），沒有加入：abcx']);

    expect(nsgGroupIdOf($b))->toBeNull();
});

it('creates no group when every checked fish is skipped', function () {
    $a = nsgFish('abc');
    $other = FishGroup::create(['name' => 'other']);
    nsgPlace($a, $other);
    $this->actingAs(nsgUser('editor'));

    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [$a->id, 9999]])
        ->assertSessionMissing('success')
        ->assertSessionHasErrors(['skipped' => "這幾條已經在別的總稱，沒有加入：abc\n這幾條魚已不存在，沒有加入：編號 9999"]);

    expect(FishGroup::where('name_key', 'abc')->exists())->toBeFalse();
});

it('reports a duplicate name before any fish skip message', function () {
    $a = nsgFish('abc');
    nsgFish('abc');
    FishGroup::create(['name' => 'ABC']);
    $this->actingAs(nsgUser('editor'));

    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [$a->id, 9999]])
        ->assertSessionHasErrors(['skipped' => FishGroup::DUPLICATE_NAME_MESSAGE]);

    expect(FishGroup::count())->toBe(1)->and(nsgGroupIdOf($a))->toBeNull();
});

it('rolls everything back when a same-name group is created between the check and the insert', function (string $label, bool $onlySecondFish) {
    $a = nsgFish('abc');
    $b = nsgFish('abc');
    $this->actingAs(nsgUser('editor'));

    // 重現「兩邊都通過重名檢查、寫入時才被搶先」：在這筆寫入之前，另一邊先把同名總稱寫進去。
    // 搶先的一邊不論是這支新增、既有的「新增總稱」或「改名」，擋下它的都是同一個唯一索引。
    // 單一連線的測試裡，退回交易也會一併退回搶先那筆，所以只斷言這邊沒有放魚、回重名訊息
    FishGroup::creating(function () {
        DB::table('fish_groups')->insert(['name' => 'abc', 'name_key' => 'abc', 'created_at' => now(), 'updated_at' => now()]);
    });

    $ids = $onlySecondFish ? [$b->id] : [$a->id, $b->id];
    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => $ids])
        ->assertRedirect('/admin/fish-groups')
        ->assertSessionHasErrors(['skipped' => FishGroup::DUPLICATE_NAME_MESSAGE])
        ->assertSessionMissing('success');

    expect(nsgGroupIdOf($a))->toBeNull()->and(nsgGroupIdOf($b))->toBeNull();
})->with([['同一批魚', false], ['不同的魚集合', true]]);

it('reports only the duplicate name when the other request took every fish while this one waited for the lock', function () {
    $a = nsgFish('abc');
    $b = nsgFish('abc');
    $this->actingAs(nsgUser('editor'));

    // 重現「兩個請求都先看到沒有總稱，第二個在等魚的鎖；第一個建立同名總稱、放入全部的魚並提交後，
    // 第二個才拿到鎖」：魚被讀出來的當下，另一邊已經提交，所以讀到的是已分組的新資料
    $groupId = null;
    Fish::retrieved(function (Fish $fish) use (&$groupId) {
        $groupId ??= DB::table('fish_groups')->insertGetId(['name' => 'abc', 'name_key' => 'abc', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('fish')->where('id', $fish->id)->update(['fish_group_id' => $groupId]);
        $fish->setRawAttributes(['fish_group_id' => $groupId] + $fish->getAttributes(), true);
    });

    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [$a->id, $b->id]])
        ->assertSessionHasErrors(['skipped' => FishGroup::DUPLICATE_NAME_MESSAGE])
        ->assertSessionMissing('success');

    expect(FishGroup::count())->toBe(1);
});

it('lets the second card skip a fish the first card already took and still add the rest', function () {
    $both = nsgFish('abc、xyz');
    $abc = nsgFish('abc');
    $xyz = nsgFish('xyz');
    $this->actingAs(nsgUser('editor'));

    // 兩張卡的舊頁面資料；先送 abc，再送 xyz（含同一條 $both）
    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [$both->id, $abc->id]])
        ->assertSessionHas('success', '已新增總稱「abc」，放入 2 條魚');
    $this->post(NSG_STORE, ['name' => 'xyz', 'fish_ids' => [$both->id, $xyz->id]])
        ->assertSessionHas('success', '已新增總稱「xyz」，放入 1 條魚')
        ->assertSessionHasErrors(['skipped' => '這幾條已經在別的總稱，沒有加入：abc、xyz']);

    expect(nsgGroupIdOf($both))->toBe(FishGroup::where('name', 'abc')->value('id'))
        ->and(nsgGroupIdOf($xyz))->toBe(FishGroup::where('name', 'xyz')->value('id'));
});

// ==================== AC 4：略過與恢復 ====================

it('dismisses a name once, moves the card to the dismissed list and restores it', function () {
    nsgFish('abc');
    nsgFish('abc');
    $this->actingAs(nsgUser('editor'));

    $this->post(NSG_DISMISS, ['name' => ' ABC '])->assertRedirect('/admin/fish-groups');
    $this->post(NSG_DISMISS, ['name' => 'abc'])->assertRedirect('/admin/fish-groups');

    expect(DB::table('fish_group_name_dismissals')->pluck('name_key')->all())->toBe(['abc']);
    [$cards, $dismissed] = nsgProps($this);
    expect($cards)->toBe([])->and(nsgCards($dismissed))->toBe([['abc', 2]]);

    // 之後新增的同名魚也不再建議
    nsgFish('abc');
    [$cards, $dismissed] = nsgProps($this);
    expect($cards)->toBe([])->and(nsgCards($dismissed))->toBe([['abc', 3]]);

    $id = $dismissed[0]['id'];
    $this->delete(NSG_DISMISS."/{$id}")->assertRedirect('/admin/fish-groups');
    $this->delete(NSG_DISMISS."/{$id}")->assertRedirect('/admin/fish-groups');

    [$cards, $dismissed] = nsgProps($this);
    expect(nsgCards($cards))->toBe([['abc', 3]])->and($dismissed)->toBe([]);
});

it('does not list a dismissed name that no longer qualifies', function () {
    $a = nsgFish('abc');
    nsgFish('abc');
    $this->actingAs(nsgUser('editor'));
    $this->post(NSG_DISMISS, ['name' => 'abc']);

    nsgPlace($a, FishGroup::create(['name' => 'other']));

    [, $dismissed] = nsgProps($this);
    expect($dismissed)->toBe([]);
});

it('keeps the dismissal when the group is created, and restoring a name with a group shows nothing', function () {
    $a = nsgFish('abc');
    $b = nsgFish('abc');
    $this->actingAs(nsgUser('editor'));
    $this->post(NSG_DISMISS, ['name' => 'abc']);
    $this->post(NSG_STORE, ['name' => 'abc', 'fish_ids' => [$a->id, $b->id]]);

    expect(DB::table('fish_group_name_dismissals')->count())->toBe(1);
    [$cards, $dismissed] = nsgProps($this);
    expect($cards)->toBe([])->and($dismissed)->toBe([]);
});

it('dismisses long and near-identical names independently', function () {
    $long = str_repeat('甲', 200);
    foreach ([$long, $long, $long.'乙', $long.'乙', 'abc', 'abc', 'abd', 'abd'] as $name) {
        nsgFish($name);
    }
    $this->actingAs(nsgUser('editor'));

    $this->post(NSG_DISMISS, ['name' => $long])->assertSessionHasNoErrors();

    [$cards, $dismissed] = nsgProps($this);
    expect(nsgCards($dismissed))->toBe([[$long, 2]])
        ->and(nsgCards($cards))->toBe([['abc', 2], ['abd', 2], [$long.'乙', 2]]);

    $this->post(NSG_DISMISS, ['name' => 'abd']);
    [$cards] = nsgProps($this);
    expect(nsgCards($cards))->toBe([['abc', 2], [$long.'乙', 2]]);

    $this->delete(NSG_DISMISS.'/'.$dismissed[0]['id']);
    [$cards] = nsgProps($this);
    expect(nsgCards($cards))->toContain([$long, 2]);
});

it('rejects an empty or too long dismiss name', function () {
    $this->actingAs(nsgUser('editor'));

    $this->post(NSG_DISMISS, ['name' => ''])->assertSessionHasErrors(['name' => '請輸入名字']);
    $this->post(NSG_DISMISS, ['name' => '　'])->assertSessionHasErrors(['name' => '請輸入名字']);
    $this->post(NSG_DISMISS, ['name' => str_repeat('a', 256)])->assertSessionHasErrors(['name' => '名字不能超過 255 個字']);

    expect(DB::table('fish_group_name_dismissals')->count())->toBe(0);
});

// ==================== #339 AC 1：已略過的建議帶魚的縮圖資料 ====================

it('gives each dismissed name its key and its fish summaries in fish id order', function () {
    $multi = nsgFish('abc、xyz');
    $plain = nsgFish('ABC');
    $this->actingAs(nsgUser('editor'));
    $this->post(NSG_DISMISS, ['name' => 'abc']);

    [, $dismissed] = nsgProps($this);

    expect($dismissed)->toHaveCount(1)
        ->and($dismissed[0]['key'])->toBe('abc')
        ->and($dismissed[0]['count'])->toBe(2)
        ->and(array_map(fn ($f) => [$f['id'], $f['name']], $dismissed[0]['fish']))
        ->toBe([[$multi->id, 'abc、xyz'], [$plain->id, 'ABC']])
        ->and(array_keys($dismissed[0]['fish'][0]))->toBe(['id', 'name', 'image_url']);
});

it('counts only live, ungrouped fish and keeps count equal to the fish list length', function () {
    nsgFish('abc');
    nsgFish('abc');
    $gone = nsgFish('abc');
    $this->actingAs(nsgUser('editor'));
    $this->post(NSG_DISMISS, ['name' => 'abc']);
    $gone->delete();

    [, $dismissed] = nsgProps($this);

    expect($dismissed[0]['count'])->toBe(2)
        ->and($dismissed[0]['fish'])->toHaveCount(2)
        ->and(collect($dismissed[0]['fish'])->pluck('id')->all())->not->toContain($gone->id);
});
