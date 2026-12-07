<?php

use App\Models\Fish;
use App\Models\FishGroup;
use App\Models\FishNote;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

const GROUP_LIST_URL = '/admin/fish-groups';
const GROUP_GONE_MESSAGE = '這個總稱已不存在';

function userWithRole(string $role): User
{
    return match ($role) {
        'admin' => User::factory()->admin()->create(),
        'editor' => User::factory()->lineEditor()->create(),
        'viewer' => User::factory()->lineViewer()->create(),
        'guest' => User::factory()->lineGuest()->create(),
    };
}

function putInGroup(Fish $fish, FishGroup $group): Fish
{
    DB::table('fish')->where('id', $fish->id)->update(['fish_group_id' => $group->id]);

    return $fish->refresh();
}

function groupIdOf(Fish $fish): ?int
{
    return DB::table('fish')->where('id', $fish->id)->value('fish_group_id');
}

// ==================== AC 1：權限 ====================

it('lets editor and admin open the group list', function (string $role) {
    $this->actingAs(userWithRole($role));

    $this->get(GROUP_LIST_URL)
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Admin/FishGroups/Index', false));
})->with(['admin', 'editor']);

it('forbids viewer and guest on every group route without changing data', function (string $role) {
    $group = FishGroup::create(['name' => 'Alpha']);
    $fish = Fish::factory()->create();
    $this->actingAs(userWithRole($role));

    $this->get(GROUP_LIST_URL)->assertForbidden();
    $this->post(GROUP_LIST_URL, ['name' => 'Beta'])->assertForbidden();
    $this->get("/admin/fish-groups/{$group->id}/edit")->assertForbidden();
    $this->put("/admin/fish-groups/{$group->id}", ['name' => 'Gamma'])->assertForbidden();
    $this->delete("/admin/fish-groups/{$group->id}")->assertForbidden();
    $this->getJson("/admin/fish-groups/{$group->id}/fish-options?q=a")->assertForbidden();
    $this->post("/admin/fish-groups/{$group->id}/fish", ['fish_ids' => [$fish->id]])->assertForbidden();
    $this->delete("/admin/fish-groups/{$group->id}/fish/{$fish->id}")->assertForbidden();

    expect(FishGroup::pluck('name')->all())->toBe(['Alpha'])
        ->and(groupIdOf($fish))->toBeNull();
})->with(['viewer', 'guest']);

it('redirects a visitor who is not logged in to the login page', function () {
    $this->get(GROUP_LIST_URL)->assertRedirect('/login');
    $this->post(GROUP_LIST_URL, ['name' => 'Beta'])->assertRedirect('/login');
});

// ==================== AC 2：建立、改名、列表 ====================

it('creates a group with the name trimmed and lists it with a zero count', function () {
    $this->actingAs(userWithRole('editor'));

    $this->post(GROUP_LIST_URL, ['name' => "  Tapez \u{3000}"])
        ->assertRedirect(GROUP_LIST_URL)
        ->assertSessionHas('success', '已新增總稱「Tapez」');

    expect(FishGroup::pluck('name')->all())->toBe(['Tapez']);

    $this->get(GROUP_LIST_URL)->assertInertia(fn (Assert $page) => $page
        ->where('groups', [['id' => FishGroup::first()->id, 'name' => 'Tapez', 'fish_count' => 0]])
    );
});

it('accepts a name of exactly 50 characters', function () {
    $this->actingAs(userWithRole('admin'));

    $this->post(GROUP_LIST_URL, ['name' => str_repeat('a', 50)])->assertSessionHasNoErrors();

    expect(FishGroup::count())->toBe(1);
});

it('rejects an invalid or duplicate name and creates nothing', function (string $name, string $message) {
    FishGroup::create(['name' => 'Tapez']);
    $this->actingAs(userWithRole('editor'));

    $this->post(GROUP_LIST_URL, ['name' => $name])->assertSessionHasErrors(['name' => $message]);

    expect(FishGroup::count())->toBe(1);
})->with([
    'empty' => ['', '請輸入總稱名稱'],
    'only spaces' => ['   ', '請輸入總稱名稱'],
    'too long' => [str_repeat('a', 51), '名稱不能超過 50 個字'],
    'same case' => ['Tapez', '這個名稱已經有了（不分大小寫）'],
    'different case' => ['tAPEZ', '這個名稱已經有了（不分大小寫）'],
    'padded' => ['  tapez  ', '這個名稱已經有了（不分大小寫）'],
]);

it('turns a database unique conflict from a simultaneous create into the duplicate-name error', function () {
    $this->actingAs(userWithRole('editor'));
    // 驗證通過之後、寫入之前，另一個人搶先建立了同名總稱
    FishGroup::creating(function () {
        DB::table('fish_groups')->insert(['name' => 'tapez', 'name_key' => 'tapez', 'created_at' => now(), 'updated_at' => now()]);
    });

    $this->post(GROUP_LIST_URL, ['name' => 'Tapez'])
        ->assertSessionHasErrors(['name' => '這個名稱已經有了（不分大小寫）']);

    expect(DB::table('fish_groups')->count())->toBe(1);
});

it('renames a group, allowing a change of case on itself but not another group name', function () {
    $mine = FishGroup::create(['name' => 'Tapez']);
    FishGroup::create(['name' => 'Anid']);
    $this->actingAs(userWithRole('editor'));

    $this->put("/admin/fish-groups/{$mine->id}", ['name' => 'tapez'])
        ->assertRedirect(GROUP_LIST_URL)
        ->assertSessionHas('success', '已改名為「tapez」');
    expect($mine->refresh()->name)->toBe('tapez');

    $this->put("/admin/fish-groups/{$mine->id}", ['name' => 'ANID'])
        ->assertSessionHasErrors(['name' => '這個名稱已經有了（不分大小寫）']);
    expect($mine->refresh()->name)->toBe('tapez');
});

it('lists groups sorted by name ignoring case and counts only live fish', function () {
    $beta = FishGroup::create(['name' => 'Beta']);
    $alpha = FishGroup::create(['name' => 'alpha']);
    $gamma = FishGroup::create(['name' => 'Gamma']);
    putInGroup(Fish::factory()->create(), $beta);
    putInGroup(Fish::factory()->create(), $beta);
    putInGroup(Fish::factory()->create(['deleted_at' => now()]), $beta);
    $this->actingAs(userWithRole('editor'));

    $this->get(GROUP_LIST_URL)->assertInertia(fn (Assert $page) => $page
        ->where('groups', [
            ['id' => $alpha->id, 'name' => 'alpha', 'fish_count' => 0],
            ['id' => $beta->id, 'name' => 'Beta', 'fish_count' => 2],
            ['id' => $gamma->id, 'name' => 'Gamma', 'fish_count' => 0],
        ])
    );
});

// ==================== AC 3：加入與移出 ====================

it('adds several fish at once and moves one that belonged to another group', function () {
    $target = FishGroup::create(['name' => 'Target']);
    $other = FishGroup::create(['name' => 'Other']);
    $free = Fish::factory()->create();
    $moved = putInGroup(Fish::factory()->create(), $other);
    $this->actingAs(userWithRole('editor'));

    $this->post("/admin/fish-groups/{$target->id}/fish", ['fish_ids' => [$free->id, $moved->id]])
        ->assertRedirect("/admin/fish-groups/{$target->id}/edit")
        ->assertSessionHas('success');

    expect(groupIdOf($free))->toBe($target->id)
        ->and(groupIdOf($moved))->toBe($target->id);

    $this->get(GROUP_LIST_URL)->assertInertia(fn (Assert $page) => $page
        ->where('groups.0.name', 'Other')->where('groups.0.fish_count', 0)
        ->where('groups.1.name', 'Target')->where('groups.1.fish_count', 2)
    );
});

it('does not complain when a fish is added to the group it is already in', function () {
    $group = FishGroup::create(['name' => 'Target']);
    $fish = putInGroup(Fish::factory()->create(), $group);
    $this->actingAs(userWithRole('editor'));

    $this->post("/admin/fish-groups/{$group->id}/fish", ['fish_ids' => [$fish->id]])->assertSessionHasNoErrors();

    expect(groupIdOf($fish))->toBe($group->id);
});

it('rejects the whole batch when one fish is soft deleted and names it', function () {
    $group = FishGroup::create(['name' => 'Target']);
    $live = Fish::factory()->create(['name' => 'live fish']);
    $gone = Fish::factory()->create(['name' => 'gone fish', 'deleted_at' => now()]);
    $this->actingAs(userWithRole('editor'));

    $response = $this->post("/admin/fish-groups/{$group->id}/fish", ['fish_ids' => [$live->id, $gone->id]]);

    $response->assertSessionHasErrors('fish_ids');
    expect(session('errors')->first('fish_ids'))->toContain('gone fish')
        ->and(groupIdOf($live))->toBeNull()
        ->and(DB::table('fish')->where('id', $gone->id)->value('fish_group_id'))->toBeNull();
});

it('rejects the whole batch when one fish id does not exist', function () {
    $group = FishGroup::create(['name' => 'Target']);
    $live = Fish::factory()->create();
    $this->actingAs(userWithRole('editor'));

    $this->post("/admin/fish-groups/{$group->id}/fish", ['fish_ids' => [$live->id, 99999]])
        ->assertSessionHasErrors('fish_ids');

    expect(groupIdOf($live))->toBeNull();
});

it('rejects an empty or non-integer fish id list with a readable message', function (mixed $ids, string $errorKey, string $message) {
    $group = FishGroup::create(['name' => 'Target']);
    $this->actingAs(userWithRole('editor'));

    $this->post("/admin/fish-groups/{$group->id}/fish", ['fish_ids' => $ids])->assertSessionHasErrors([$errorKey => $message]);
})->with([
    'empty list' => [[], 'fish_ids', '請至少選一條魚'],
    'not integers' => [['abc'], 'fish_ids.0', '魚的編號不正確'],
]);

it('removes a fish from its group and leaves a fish of another group alone', function () {
    $group = FishGroup::create(['name' => 'Target']);
    $other = FishGroup::create(['name' => 'Other']);
    $mine = putInGroup(Fish::factory()->create(), $group);
    $theirs = putInGroup(Fish::factory()->create(), $other);
    $this->actingAs(userWithRole('editor'));

    $this->delete("/admin/fish-groups/{$group->id}/fish/{$mine->id}")
        ->assertRedirect("/admin/fish-groups/{$group->id}/edit")
        ->assertSessionHas('success', "已將「{$mine->name}」移出");
    $this->delete("/admin/fish-groups/{$group->id}/fish/{$theirs->id}");

    expect(groupIdOf($mine))->toBeNull()
        ->and(groupIdOf($theirs))->toBe($other->id);
});

it('shows the edit page with live members only', function () {
    $group = FishGroup::create(['name' => 'Target']);
    $member = putInGroup(Fish::factory()->create(['name' => 'member fish']), $group);
    putInGroup(Fish::factory()->create(['name' => 'deleted fish', 'deleted_at' => now()]), $group);
    $this->actingAs(userWithRole('admin'));

    $this->get("/admin/fish-groups/{$group->id}/edit")->assertInertia(fn (Assert $page) => $page
        ->component('Admin/FishGroups/Edit', false)
        ->where('group', ['id' => $group->id, 'name' => 'Target'])
        ->has('fish', 1)
        ->where('fish.0.id', $member->id)
        ->where('fish.0.name', 'member fish')
        ->has('fish.0.image_url')
    );
});

it('searches fish by name ignoring case and tells which group each belongs to', function () {
    $group = FishGroup::create(['name' => 'Target']);
    $other = FishGroup::create(['name' => 'Other']);
    $free = Fish::factory()->create(['name' => 'Mareta Tapez']);
    $taken = putInGroup(Fish::factory()->create(['name' => 'tapez']), $other);
    Fish::factory()->create(['name' => 'unrelated']);
    Fish::factory()->create(['name' => 'tapez deleted', 'deleted_at' => now()]);
    $this->actingAs(userWithRole('editor'));

    $response = $this->getJson("/admin/fish-groups/{$group->id}/fish-options?q=TAPEZ")->assertOk();

    expect($response->json('has_more'))->toBeFalse();
    $rows = collect($response->json('data'))->keyBy('id');
    expect($rows->keys()->sort()->values()->all())->toBe(collect([$free->id, $taken->id])->sort()->values()->all())
        ->and($rows[$free->id]['group_name'])->toBeNull()
        ->and($rows[$taken->id]['group_name'])->toBe('Other')
        ->and($rows[$free->id])->toHaveKeys(['id', 'name', 'image_url', 'group_name']);
});

it('returns at most 20 search results and says there are more', function () {
    $group = FishGroup::create(['name' => 'Target']);
    Fish::factory()->count(21)->sequence(fn ($s) => ['name' => 'veras '.$s->index])->create();
    $this->actingAs(userWithRole('editor'));

    $response = $this->getJson("/admin/fish-groups/{$group->id}/fish-options?q=veras")->assertOk();

    expect($response->json('data'))->toHaveCount(20)
        ->and($response->json('has_more'))->toBeTrue();
});

it('does not search when the keyword is empty', function () {
    $group = FishGroup::create(['name' => 'Target']);
    Fish::factory()->create(['name' => 'veras']);
    $this->actingAs(userWithRole('editor'));

    $this->getJson("/admin/fish-groups/{$group->id}/fish-options?q=%20%20")
        ->assertOk()
        ->assertJson(['data' => [], 'has_more' => false]);
});

// ==================== AC 4：刪除總稱 ====================

it('deletes a group, leaves its fish ungrouped and untouched, and tells how many', function () {
    $group = FishGroup::create(['name' => 'Target']);
    $fish = putInGroup(Fish::factory()->create(['name' => 'keep me']), $group);
    putInGroup(Fish::factory()->create(), $group);
    FishNote::factory()->create(['fish_id' => $fish->id]);
    $this->actingAs(userWithRole('editor'));

    $this->delete("/admin/fish-groups/{$group->id}")
        ->assertRedirect(GROUP_LIST_URL)
        ->assertSessionHas('success', '已刪除總稱「Target」，底下 2 條魚變成未分組');

    expect(FishGroup::count())->toBe(0)
        ->and(groupIdOf($fish))->toBeNull()
        ->and(Fish::count())->toBe(2)
        ->and($fish->refresh()->name)->toBe('keep me')
        ->and(FishNote::where('fish_id', $fish->id)->count())->toBe(1);
});

// ==================== 不存在的總稱 ====================

it('answers a missing group with 404 on pages and a redirect with a message on writes', function () {
    $fish = Fish::factory()->create();
    $this->actingAs(userWithRole('editor'));

    $this->get('/admin/fish-groups/99999/edit')->assertNotFound();
    $this->getJson('/admin/fish-groups/99999/fish-options?q=a')->assertNotFound();

    $this->put('/admin/fish-groups/99999', ['name' => 'X'])->assertRedirect(GROUP_LIST_URL)->assertSessionHas('error', GROUP_GONE_MESSAGE);
    $this->delete('/admin/fish-groups/99999')->assertRedirect(GROUP_LIST_URL)->assertSessionHas('error', GROUP_GONE_MESSAGE);
    $this->post('/admin/fish-groups/99999/fish', ['fish_ids' => [$fish->id]])->assertRedirect(GROUP_LIST_URL)->assertSessionHas('error', GROUP_GONE_MESSAGE);
    $this->delete("/admin/fish-groups/99999/fish/{$fish->id}")->assertRedirect(GROUP_LIST_URL)->assertSessionHas('error', GROUP_GONE_MESSAGE);

    expect(groupIdOf($fish))->toBeNull();
});

it('answers a rename of a missing group with the redirect even when the name is invalid or taken', function (string $name) {
    FishGroup::create(['name' => 'Taken']);
    $this->actingAs(userWithRole('editor'));

    $this->put('/admin/fish-groups/99999', ['name' => $name])
        ->assertRedirect(GROUP_LIST_URL)
        ->assertSessionHas('error', GROUP_GONE_MESSAGE)
        ->assertSessionHasNoErrors();
})->with(['empty' => [''], 'too long' => [str_repeat('a', 51)], 'taken by another group' => ['taken']]);

it('treats a group deleted after the first check but before the batch starts as gone', function () {
    $group = FishGroup::create(['name' => 'Target']);
    $fish = Fish::factory()->create();
    $this->actingAs(userWithRole('editor'));
    $deleted = false;
    DB::listen(function ($query) use (&$deleted, $group) {
        // 第一次確認總稱存在的查詢一結束，另一個人就把它刪了
        if (! $deleted && stripos($query->sql, 'fish_groups') !== false) {
            $deleted = true;
            DB::table('fish_groups')->where('id', $group->id)->delete();
        }
    });

    $this->post("/admin/fish-groups/{$group->id}/fish", ['fish_ids' => [$fish->id]])
        ->assertRedirect(GROUP_LIST_URL)
        ->assertSessionHas('error', GROUP_GONE_MESSAGE);

    expect(groupIdOf($fish))->toBeNull();
});

it('treats a group deleted while the batch is running as gone when the foreign key refuses the write', function () {
    $group = FishGroup::create(['name' => 'Target']);
    $fish = Fish::factory()->create();
    $this->actingAs(userWithRole('editor'));
    $deleted = false;
    DB::listen(function ($query) use (&$deleted, $group) {
        // 批次已確認總稱存在、正在查魚時，另一個人把總稱刪了
        $isFishSelect = stripos($query->sql, 'select') === 0 && preg_match('/from\s+[`"]fish[`"]/i', $query->sql);
        if (! $deleted && $isFishSelect) {
            $deleted = true;
            DB::table('fish_groups')->where('id', $group->id)->delete();
        }
    });

    $this->post("/admin/fish-groups/{$group->id}/fish", ['fish_ids' => [$fish->id]])
        ->assertRedirect(GROUP_LIST_URL)
        ->assertSessionHas('error', GROUP_GONE_MESSAGE);

    expect($deleted)->toBeTrue()
        ->and(groupIdOf($fish))->toBeNull();
});

it('enforces name uniqueness ignoring case in the schema itself', function () {
    FishGroup::create(['name' => 'Tapez']);

    expect(fn () => DB::table('fish_groups')->insert(['name' => 'TAPEZ', 'name_key' => 'tapez', 'created_at' => now(), 'updated_at' => now()]))
        ->toThrow(\Illuminate\Database\QueryException::class);
});
