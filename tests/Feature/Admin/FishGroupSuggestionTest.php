<?php

use App\Models\Fish;
use App\Models\FishGroup;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

function sugUser(string $role): User
{
    return match ($role) {
        'admin' => User::factory()->admin()->create(),
        'editor' => User::factory()->lineEditor()->create(),
        'viewer' => User::factory()->lineViewer()->create(),
        'guest' => User::factory()->lineGuest()->create(),
    };
}

function sugFish(string $name): Fish
{
    return Fish::factory()->create(['name' => $name]);
}

function sugGroupIdOf(Fish $fish): ?int
{
    return DB::table('fish')->where('id', $fish->id)->value('fish_group_id');
}

function sugPlace(Fish $fish, FishGroup $group): void
{
    DB::table('fish')->where('id', $fish->id)->update(['fish_group_id' => $group->id]);
}

/** @return array{0:list<array>,1:list<array>} 編輯頁的 suggestions 與 excluded props */
function sugProps($test, FishGroup $group): array
{
    $props = [];
    $test->get("/admin/fish-groups/{$group->id}/edit")->assertOk()
        ->assertInertia(function (Assert $page) use (&$props) {
            $props = $page->toArray()['props'];
        });

    return [$props['suggestions'], $props['excluded']];
}

function sugPairs(array $suggestions): array
{
    return array_map(fn ($s) => [$s['name'], $s['reason']], $suggestions);
}

const SUG_SAME = '名字完全一樣';

// ==================== AC 1：權限 ====================

it('forbids viewer and guest on the three routes without changing data', function (string $role) {
    $group = FishGroup::create(['name' => 'abc']);
    $fish = sugFish('abc');
    $this->actingAs(sugUser($role));

    $this->post("/admin/fish-groups/{$group->id}/suggestions", ['fish_ids' => [$fish->id]])->assertForbidden();
    $this->post("/admin/fish-groups/{$group->id}/exclusions", ['fish_id' => $fish->id])->assertForbidden();
    $this->delete("/admin/fish-groups/{$group->id}/exclusions/{$fish->id}")->assertForbidden();

    expect(sugGroupIdOf($fish))->toBeNull()
        ->and(DB::table('fish_group_exclusions')->count())->toBe(0);
})->with(['viewer', 'guest']);

it('redirects a visitor who is not logged in to the login page', function () {
    $group = FishGroup::create(['name' => 'abc']);

    $this->post("/admin/fish-groups/{$group->id}/suggestions", ['fish_ids' => [1]])->assertRedirect('/login');
    $this->post("/admin/fish-groups/{$group->id}/exclusions", ['fish_id' => 1])->assertRedirect('/login');
    $this->delete("/admin/fish-groups/{$group->id}/exclusions/1")->assertRedirect('/login');
});

it('lets editor and admin see the suggestions', function (string $role) {
    $group = FishGroup::create(['name' => 'abc']);
    sugFish('abc');
    $this->actingAs(sugUser($role));

    [$suggestions] = sugProps($this, $group);

    expect(sugPairs($suggestions))->toBe([['abc', SUG_SAME]]);
})->with(['editor', 'admin']);

// ==================== AC 2：推薦規則 ====================

it('suggests by exact name, exact part of a 、 list, or whole words, with the first matching reason', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $a = sugFish('abc');
    $b = sugFish('xyz、abc');
    $c = sugFish('abc def');
    $d = sugFish('def abc');
    $e = sugFish('ABC');
    $this->actingAs(sugUser('editor'));

    [$suggestions] = sugProps($this, $group);

    expect(sugPairs($suggestions))->toBe([
        ['abc', SUG_SAME],
        ['xyz、abc', '「abc」這個名字一樣'],
        ['abc def', '名字裡有「abc」這個字'],
        ['def abc', '名字裡有「abc」這個字'],
        ['ABC', SUG_SAME],
    ])->and(array_column($suggestions, 'id'))->toBe([$a->id, $b->id, $c->id, $d->id, $e->id]);
});

it('matches words in order for a multi-word group name', function () {
    $group = FishGroup::create(['name' => 'abc def']);
    sugFish('ghi abc def');
    sugFish('def abc');
    sugFish('abc ghi def');
    $this->actingAs(sugUser('editor'));

    [$suggestions] = sugProps($this, $group);

    expect(sugPairs($suggestions))->toBe([['ghi abc def', '名字裡有「abc def」這個字']]);
});

it('ignores edge whitespace including full-width and empty fragments', function () {
    $group = FishGroup::create(['name' => 'abc']);
    sugFish("\u{3000}abc ");
    sugFish('、、');
    sugFish('  ');
    sugFish('xyz、、abc');
    $this->actingAs(sugUser('editor'));

    [$suggestions] = sugProps($this, $group);

    expect(array_column($suggestions, 'name'))->toBe(["\u{3000}abc ", 'xyz、、abc']);
});

it('does not suggest partial words, grouped, soft-deleted or excluded fish', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $other = FishGroup::create(['name' => 'other']);
    sugFish('abcx');
    $grouped = sugFish('abc');
    sugPlace($grouped, $other);
    $inThis = sugFish('abc def');
    sugPlace($inThis, $group);
    sugFish('abc gone')->delete();
    $excluded = sugFish('abc excl');
    DB::table('fish_group_exclusions')->insert(['fish_group_id' => $group->id, 'fish_id' => $excluded->id]);
    $this->actingAs(sugUser('editor'));

    [$suggestions] = sugProps($this, $group);

    expect($suggestions)->toBe([]);
});

it('still suggests a fish excluded from another group', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $other = FishGroup::create(['name' => 'zzz']);
    $fish = sugFish('abc');
    DB::table('fish_group_exclusions')->insert(['fish_group_id' => $other->id, 'fish_id' => $fish->id]);
    $this->actingAs(sugUser('editor'));

    [$suggestions] = sugProps($this, $group);

    expect(array_column($suggestions, 'id'))->toBe([$fish->id]);
});

// ==================== AC 3：採用 ====================

it('adopts the checked fish and reports the count', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $a = sugFish('abc');
    $b = sugFish('abc def');
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/suggestions", ['fish_ids' => [$a->id, $b->id]])
        ->assertRedirect("/admin/fish-groups/{$group->id}/edit")
        ->assertSessionHas('success', '已加入 2 條魚');

    expect(sugGroupIdOf($a))->toBe($group->id)->and(sugGroupIdOf($b))->toBe($group->id);
});

it('requires at least one fish id', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/suggestions", ['fish_ids' => []])
        ->assertSessionHasErrors('fish_ids');
});

it('skips fish that moved to another group but still adds the rest', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $other = FishGroup::create(['name' => 'other']);
    $ok = sugFish('abc');
    $moved = sugFish('abc moved');
    $ids = [$ok->id, $moved->id];
    sugPlace($moved, $other);
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/suggestions", ['fish_ids' => $ids])
        ->assertSessionHas('success', '已加入 1 條魚')
        ->assertSessionHasErrors(['skipped' => '這幾條已經在別的總稱，沒有加入：abc moved']);

    expect(sugGroupIdOf($ok))->toBe($group->id)->and(sugGroupIdOf($moved))->toBe($other->id);
});

it('skips deleted fish showing names for soft deletes and numbers for missing ids', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $ok = sugFish('abc');
    $soft = sugFish('abc soft');
    $soft->delete();
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/suggestions", ['fish_ids' => [$ok->id, $soft->id, 999999]])
        ->assertSessionHas('success', '已加入 1 條魚')
        ->assertSessionHasErrors(['skipped' => '這幾條魚已不存在，沒有加入：abc soft、編號 999999']);

    expect(sugGroupIdOf($ok))->toBe($group->id);
});

it('skips fish whose name no longer matches the current group name', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $renamedFish = sugFish('abc');
    $ok = sugFish('abc def');
    $ids = [$renamedFish->id, $ok->id];
    $renamedFish->update(['name' => 'qrs']);
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/suggestions", ['fish_ids' => $ids])
        ->assertSessionHas('success', '已加入 1 條魚')
        ->assertSessionHasErrors(['skipped' => '這幾條已不符合推薦（改名或已排除），沒有加入：qrs']);

    expect(sugGroupIdOf($renamedFish))->toBeNull()->and(sugGroupIdOf($ok))->toBe($group->id);
});

it('skips everything when the group was renamed after the page was opened', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $fish = sugFish('abc');
    $group->update(['name' => 'rename']);
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/suggestions", ['fish_ids' => [$fish->id]])
        ->assertSessionMissing('success')
        ->assertSessionHasErrors(['skipped' => '這幾條已不符合推薦（改名或已排除），沒有加入：abc']);

    expect(sugGroupIdOf($fish))->toBeNull();
});

it('skips a fish excluded by someone else after the page was opened', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $fish = sugFish('abc');
    DB::table('fish_group_exclusions')->insert(['fish_group_id' => $group->id, 'fish_id' => $fish->id]);
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/suggestions", ['fish_ids' => [$fish->id]])
        ->assertSessionHasErrors(['skipped' => '這幾條已不符合推薦（改名或已排除），沒有加入：abc']);

    expect(sugGroupIdOf($fish))->toBeNull();
});

it('silently ignores fish already in this group', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $already = sugFish('abc');
    $fresh = sugFish('abc def');
    sugPlace($already, $group);
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/suggestions", ['fish_ids' => [$already->id, $fresh->id]])
        ->assertSessionHas('success', '已加入 1 條魚')
        ->assertSessionHasNoErrors();
});

it('tells the user when every checked fish is already in the group', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $already = sugFish('abc');
    sugPlace($already, $group);
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/suggestions", ['fish_ids' => [$already->id]])
        ->assertSessionMissing('success')
        ->assertSessionHas('error', '勾選的魚都已經在這個總稱裡');
});

it('sends the user to the list when the group is gone', function () {
    $fish = sugFish('abc');
    $this->actingAs(sugUser('editor'));

    $this->post('/admin/fish-groups/999999/suggestions', ['fish_ids' => [$fish->id]])
        ->assertRedirect('/admin/fish-groups')
        ->assertSessionHas('error', '這個總稱已不存在');

    expect(sugGroupIdOf($fish))->toBeNull();
});

// ==================== AC 4：不是這組 ====================

it('excludes a fish once and is safe to repeat', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $fish = sugFish('abc');
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/exclusions", ['fish_id' => $fish->id])
        ->assertRedirect("/admin/fish-groups/{$group->id}/edit");
    $this->post("/admin/fish-groups/{$group->id}/exclusions", ['fish_id' => $fish->id])
        ->assertRedirect("/admin/fish-groups/{$group->id}/edit");

    expect(DB::table('fish_group_exclusions')->count())->toBe(1);
    [$suggestions, $excluded] = sugProps($this, $group);
    expect($suggestions)->toBe([])->and(array_column($excluded, 'name'))->toBe(['abc']);
});

it('keeps the exclusion per group', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $other = FishGroup::create(['name' => 'abc def']);
    $fish = sugFish('abc def');
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/exclusions", ['fish_id' => $fish->id]);

    [$suggestions] = sugProps($this, $other);
    expect(array_column($suggestions, 'id'))->toBe([$fish->id]);
});

it('restores an excluded fish so it is suggested again when it still matches', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $fish = sugFish('abc');
    DB::table('fish_group_exclusions')->insert(['fish_group_id' => $group->id, 'fish_id' => $fish->id]);
    $this->actingAs(sugUser('editor'));

    $this->delete("/admin/fish-groups/{$group->id}/exclusions/{$fish->id}")
        ->assertRedirect("/admin/fish-groups/{$group->id}/edit");
    $this->delete("/admin/fish-groups/{$group->id}/exclusions/{$fish->id}")
        ->assertRedirect("/admin/fish-groups/{$group->id}/edit");

    [$suggestions, $excluded] = sugProps($this, $group);
    expect(array_column($suggestions, 'id'))->toBe([$fish->id])->and($excluded)->toBe([]);
});

it('keeps a renamed excluded fish listed and does not suggest it after restoring', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $fish = sugFish('abc');
    DB::table('fish_group_exclusions')->insert(['fish_group_id' => $group->id, 'fish_id' => $fish->id]);
    $fish->update(['name' => 'qrs']);
    $this->actingAs(sugUser('editor'));

    [, $excluded] = sugProps($this, $group);
    expect(array_column($excluded, 'name'))->toBe(['qrs']);

    $this->delete("/admin/fish-groups/{$group->id}/exclusions/{$fish->id}");
    [$suggestions] = sugProps($this, $group);
    expect($suggestions)->toBe([]);
});

it('hides soft-deleted fish from the excluded list but keeps the record', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $fish = sugFish('abc');
    DB::table('fish_group_exclusions')->insert(['fish_group_id' => $group->id, 'fish_id' => $fish->id]);
    $fish->delete();
    $this->actingAs(sugUser('editor'));

    [, $excluded] = sugProps($this, $group);

    expect($excluded)->toBe([])->and(DB::table('fish_group_exclusions')->count())->toBe(1);
});

it('removes exclusions with the group and with a force-deleted fish', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $other = FishGroup::create(['name' => 'xyz']);
    $fish = sugFish('abc');
    $gone = sugFish('xyz');
    DB::table('fish_group_exclusions')->insert([
        ['fish_group_id' => $group->id, 'fish_id' => $fish->id],
        ['fish_group_id' => $other->id, 'fish_id' => $gone->id],
    ]);

    $group->delete();
    expect(DB::table('fish_group_exclusions')->count())->toBe(1);

    $gone->forceDelete();
    expect(DB::table('fish_group_exclusions')->count())->toBe(0);
});

it('answers group-gone for exclude and restore without writing', function () {
    $fish = sugFish('abc');
    $this->actingAs(sugUser('editor'));

    $this->post('/admin/fish-groups/999999/exclusions', ['fish_id' => $fish->id])
        ->assertRedirect('/admin/fish-groups')
        ->assertSessionHas('error', '這個總稱已不存在');
    $this->delete("/admin/fish-groups/999999/exclusions/{$fish->id}")
        ->assertRedirect('/admin/fish-groups')
        ->assertSessionHas('error', '這個總稱已不存在');

    expect(DB::table('fish_group_exclusions')->count())->toBe(0);
});

it('answers group-gone when the group is deleted right while restoring', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $fish = sugFish('abc');
    DB::table('fish_group_exclusions')->insert(['fish_group_id' => $group->id, 'fish_id' => $fish->id]);
    $this->actingAs(sugUser('editor'));
    $deleted = false;
    // 模擬另一個請求在這個請求處理到一半時刪掉總稱
    DB::beforeExecuting(function (string $sql) use ($group, &$deleted) {
        if (! $deleted && str_starts_with($sql, 'delete from') && str_contains($sql, 'fish_group_exclusions')) {
            $deleted = true;
            DB::table('fish_groups')->where('id', $group->id)->delete();
        }
    });

    $this->delete("/admin/fish-groups/{$group->id}/exclusions/{$fish->id}")
        ->assertRedirect('/admin/fish-groups')
        ->assertSessionHas('error', '這個總稱已不存在');

    expect($deleted)->toBeTrue();
});

it('refuses to exclude a deleted fish but lets restore be repeated', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $fish = sugFish('abc');
    $fish->delete();
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/exclusions", ['fish_id' => $fish->id])
        ->assertSessionHas('error', '這條魚已不存在');
    $this->delete("/admin/fish-groups/{$group->id}/exclusions/{$fish->id}")
        ->assertRedirect("/admin/fish-groups/{$group->id}/edit");

    expect(DB::table('fish_group_exclusions')->count())->toBe(0);
});

// ==================== AC 5：既有功能不變 ====================

it('still lets an excluded fish be added by hand', function () {
    $group = FishGroup::create(['name' => 'abc']);
    $fish = sugFish('abc');
    DB::table('fish_group_exclusions')->insert(['fish_group_id' => $group->id, 'fish_id' => $fish->id]);
    $this->actingAs(sugUser('editor'));

    $this->post("/admin/fish-groups/{$group->id}/fish", ['fish_ids' => [$fish->id]])
        ->assertSessionHas('success', '已加入 1 條魚');

    expect(sugGroupIdOf($fish))->toBe($group->id);
});
