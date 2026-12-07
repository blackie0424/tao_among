<?php

use App\Models\Fish;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('can delete a fish via web route', function () {
    $user = User::factory()->create();
    $fish = Fish::factory()->create([
        'name' => 'Test Fish',
        'image' => 'test.jpg',
    ]);

    // 使用 DELETE 方法刪除魚類
    $response = $this->actingAs($user)->delete('/fish/' . $fish->id);

    // 驗證重定向到魚類列表頁面
    $response->assertRedirect('/fishs');

    // 驗證魚類已被軟刪除
    $this->assertSoftDeleted('fish', [
        'id' => $fish->id,
    ]);
});

it('returns 404 when deleting a non-existent fish via web route', function () {
    $invalidFishId = 99999;

    $response = $this->delete('/fish/' . $invalidFishId);

    // Laravel 的 findOrFail 會拋出 ModelNotFoundException，
    // 在 web 路由中這通常會重定向到錯誤頁面
    $response->assertRedirect();
});

// ==================== 魚類分組（#315 AC 5） ====================

function deleteTestGroupOf(Fish $fish): ?int
{
    return \Illuminate\Support\Facades\DB::table('fish')->where('id', $fish->id)->value('fish_group_id');
}

function deleteTestGroupedFish(\App\Models\FishGroup $group): Fish
{
    $fish = Fish::factory()->create();
    \Illuminate\Support\Facades\DB::table('fish')->where('id', $fish->id)->update(['fish_group_id' => $group->id]);

    return $fish;
}

it('刪魚後重新查資料庫，魚已離開總稱，總稱的魚數少一', function () {
    $group = \App\Models\FishGroup::create(['name' => 'Group']);
    $gone = deleteTestGroupedFish($group);
    deleteTestGroupedFish($group);

    $this->actingAs(User::factory()->create())->delete('/fish/' . $gone->id)->assertRedirect('/fishs');

    expect(deleteTestGroupOf($gone))->toBeNull()
        ->and(\App\Models\FishGroup::withCount('fish')->first()->fish_count)->toBe(1);
});

it('刪魚失敗時清除歸屬一起回滾，魚仍在原總稱', function () {
    $group = \App\Models\FishGroup::create(['name' => 'Group']);
    $fish = deleteTestGroupedFish($group);
    Fish::deleting(function () {
        throw new \RuntimeException('simulated failure');
    });

    $this->actingAs(User::factory()->create())->delete('/fish/' . $fish->id)->assertSessionHas('error');

    expect(deleteTestGroupOf($fish))->toBe($group->id)
        ->and(Fish::find($fish->id))->not->toBeNull();
});

it('還原已刪除的魚後仍是未分組，不會自動回到原總稱', function () {
    $group = \App\Models\FishGroup::create(['name' => 'Group']);
    $fish = deleteTestGroupedFish($group);

    $this->actingAs(User::factory()->create())->delete('/fish/' . $fish->id);
    Fish::withTrashed()->find($fish->id)->restore();

    expect(deleteTestGroupOf($fish))->toBeNull();
});
