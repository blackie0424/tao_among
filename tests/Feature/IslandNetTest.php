<?php

use App\Models\Fish;
use App\Models\FishTribeResponse;
use App\Models\IslandCharacter;
use App\Models\IslandCollectedFish;
use App\Models\IslandNetFish;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;

uses(RefreshDatabase::class);

// #243：網袋——釣起的魚放進網袋（最多 3 格、存伺服器），帶回部落問
// #247：同一條魚可佔好幾格、放進時一起收進圖鑑、問家人或放回海裡一次拿出最早的一格

function netPlayer(string $tribe = 'yayo', string $name = '阿海'): User
{
    $user = User::factory()->create();
    IslandCharacter::create(['user_id' => $user->id, 'name' => $name, 'tribe' => $tribe]);

    return $user;
}

function netCharacterOf(User $user): IslandCharacter
{
    return IslandCharacter::where('user_id', $user->id)->firstOrFail();
}

function putInNet(User $user, int $fishId)
{
    return test()->actingAs($user)->post("/island/net/{$fishId}");
}

function releaseFromNet(User $user, int $fishId)
{
    return test()->actingAs($user)->delete("/island/net/{$fishId}");
}

function netFishIds(User $user): array
{
    return IslandNetFish::where('island_character_id', netCharacterOf($user)->id)->orderBy('id')->pluck('fish_id')->all();
}

function netAt(User $user, Fish $fish, string $at): void
{
    IslandNetFish::create(['island_character_id' => netCharacterOf($user)->id, 'fish_id' => $fish->id, 'netted_at' => $at]);
}

// AC 1：放進網袋

it('#243 放進網袋：記下放進的時間、回上一頁', function () {
    Carbon::setTestNow('2026-11-29 09:00:00');
    $player = netPlayer();
    $fish = Fish::factory()->create();

    putInNet($player, $fish->id)->assertRedirect()->assertSessionHasNoErrors();

    $row = IslandNetFish::firstOrFail();
    expect($row->island_character_id)->toBe(netCharacterOf($player)->id)
        ->and($row->fish_id)->toBe($fish->id)
        ->and($row->netted_at->toDateTimeString())->toBe('2026-11-29 09:00:00');
});

it('#243 網袋已有 3 條：拒收，訊息「網袋滿了，先回部落問問看」', function () {
    $player = netPlayer();
    foreach (Fish::factory()->count(3)->create() as $fish) {
        netAt($player, $fish, '2026-11-29 08:00:00');
    }
    $fourth = Fish::factory()->create();

    putInNet($player, $fourth->id)->assertSessionHasErrors(['fish' => '網袋滿了，先回部落問問看']);

    expect(netFishIds($player))->not->toContain($fourth->id)
        ->and(count(netFishIds($player)))->toBe(3);
});

it('#243 網袋裡被軟刪除的魚不佔容量：另外 2 條加上軟刪除的 1 條時還能放', function () {
    $player = netPlayer();
    [$a, $b, $c] = Fish::factory()->count(3)->create()->all();
    foreach ([$a, $b, $c] as $fish) {
        netAt($player, $fish, '2026-11-29 08:00:00');
    }
    $c->delete();
    $fourth = Fish::factory()->create();

    putInNet($player, $fourth->id)->assertSessionHasNoErrors();

    expect(netFishIds($player))->toContain($fourth->id);
});

it('#247 AC 2 同一條魚已在網袋再放：新的一格，原本那格的時間不變', function () {
    $player = netPlayer();
    $fish = Fish::factory()->create();
    netAt($player, $fish, '2026-11-29 08:00:00');
    Carbon::setTestNow('2026-11-29 09:00:00');

    putInNet($player, $fish->id)->assertSessionHasNoErrors();

    expect(netFishIds($player))->toBe([$fish->id, $fish->id])
        ->and(IslandNetFish::orderBy('id')->pluck('netted_at')->map->toDateTimeString()->all())
        ->toBe(['2026-11-29 08:00:00', '2026-11-29 09:00:00']);
});

it('#247 AC 2 網袋滿了時再放已在網袋的那條：也拒收', function () {
    $player = netPlayer();
    $fish = Fish::factory()->count(3)->create();
    foreach ($fish as $one) {
        netAt($player, $one, '2026-11-29 08:00:00');
    }

    putInNet($player, $fish[0]->id)->assertSessionHasErrors(['fish' => '網袋滿了，先回部落問問看']);

    expect(IslandNetFish::count())->toBe(3);
});

it('#247 AC 2 放進網袋時還不在圖鑑：一起收進圖鑑，收集時間是放進的時間', function () {
    Carbon::setTestNow('2026-11-29 09:00:00');
    $player = netPlayer();
    $fish = Fish::factory()->create();

    putInNet($player, $fish->id)->assertSessionHasNoErrors();

    $row = IslandCollectedFish::firstOrFail();
    expect($row->island_character_id)->toBe(netCharacterOf($player)->id)
        ->and($row->fish_id)->toBe($fish->id)
        ->and($row->collected_at->toDateTimeString())->toBe('2026-11-29 09:00:00');
});

it('#247 AC 2 放進網袋時已在圖鑑：收集時間不變、不重複', function () {
    $player = netPlayer();
    $fish = Fish::factory()->create();
    IslandCollectedFish::create(['island_character_id' => netCharacterOf($player)->id, 'fish_id' => $fish->id, 'collected_at' => '2026-11-28 10:00:00']);
    Carbon::setTestNow('2026-11-29 09:00:00');

    putInNet($player, $fish->id)->assertSessionHasNoErrors();

    expect(IslandCollectedFish::count())->toBe(1)
        ->and(IslandCollectedFish::first()->collected_at->toDateTimeString())->toBe('2026-11-28 10:00:00');
});

it('#247 AC 2 網袋滿了被拒收：圖鑑也不新增', function () {
    $player = netPlayer();
    foreach (Fish::factory()->count(3)->create() as $fish) {
        netAt($player, $fish, '2026-11-29 08:00:00');
    }
    $fourth = Fish::factory()->create();

    putInNet($player, $fourth->id)->assertSessionHasErrors('fish');

    expect(IslandCollectedFish::count())->toBe(0);
});

it('#243 軟刪除的魚不能放進網袋：驗證錯誤「這條魚已經不在了」', function () {
    $player = netPlayer();
    $fish = Fish::factory()->create();
    $fish->delete();

    putInNet($player, $fish->id)->assertRedirect()->assertSessionHasErrors(['fish' => '這條魚已經不在了']);

    expect(IslandNetFish::count())->toBe(0);
});

it('#243 不存在的魚編號：找不到', function () {
    putInNet(netPlayer(), 999999)->assertNotFound();

    expect(IslandNetFish::count())->toBe(0);
});

it('#243 遊戲訪客帳號（設角色就登入、沒有 email）可以放進網袋', function () {
    $guest = IslandCharacter::createGuest('阿海', 'yayo');
    $fish = Fish::factory()->create();

    putInNet($guest, $fish->id)->assertSessionHasNoErrors();

    expect(netFishIds($guest))->toBe([$fish->id]);
});

it('#243 沒有角色的使用者不能放進網袋（先去設角色）', function () {
    $user = User::factory()->create();
    $fish = Fish::factory()->create();

    test()->actingAs($user)->post("/island/net/{$fish->id}")->assertRedirect(route('island.character'));

    expect(IslandNetFish::count())->toBe(0);
});

it('#243 沒登入不能放進網袋（先去設角色）', function () {
    $fish = Fish::factory()->create();

    test()->post("/island/net/{$fish->id}")->assertRedirect(route('island.character'));

    expect(IslandNetFish::count())->toBe(0);
});

it('#243 只放進自己角色的網袋：別人滿了不影響我，別人的網袋不變', function () {
    $player = netPlayer('yayo', '甲');
    $other = netPlayer('yayo', '乙');
    foreach (Fish::factory()->count(3)->create() as $fish) {
        netAt($other, $fish, '2026-11-29 08:00:00');
    }
    $mine = Fish::factory()->create();

    putInNet($player, $mine->id)->assertSessionHasNoErrors();

    expect(netFishIds($player))->toBe([$mine->id])
        ->and(count(netFishIds($other)))->toBe(3);
});

// AC 6：放回海裡（已決 1）

it('#243 放回海裡：那條離開網袋、回上一頁；不在網袋時不做事', function () {
    $player = netPlayer();
    [$a, $b] = Fish::factory()->count(2)->create()->all();
    netAt($player, $a, '2026-11-29 08:00:00');
    netAt($player, $b, '2026-11-29 08:05:00');

    releaseFromNet($player, $a->id)->assertRedirect()->assertSessionHasNoErrors();
    releaseFromNet($player, $a->id)->assertRedirect()->assertSessionHasNoErrors();

    expect(netFishIds($player))->toBe([$b->id]);
});

it('#247 AC 3 同一條魚有好幾格：一次只拿出最早放進的那一格', function () {
    $player = netPlayer();
    $fish = Fish::factory()->create();
    netAt($player, $fish, '2026-11-29 09:00:00');
    netAt($player, $fish, '2026-11-29 08:00:00');

    releaseFromNet($player, $fish->id)->assertRedirect()->assertSessionHasNoErrors();

    expect(IslandNetFish::pluck('netted_at')->map->toDateTimeString()->all())->toBe(['2026-11-29 09:00:00']);
});

it('#247 AC 3 同一秒放進的兩格：先拿紀錄編號小的', function () {
    $player = netPlayer();
    $fish = Fish::factory()->create();
    netAt($player, $fish, '2026-11-29 08:00:00');
    netAt($player, $fish, '2026-11-29 08:00:00');
    [$first, $second] = IslandNetFish::orderBy('id')->pluck('id')->all();

    releaseFromNet($player, $fish->id);

    expect(IslandNetFish::pluck('id')->all())->toBe([$second])
        ->and($first)->toBeLessThan($second);
});

it('#243 放回海裡只動自己的網袋', function () {
    $player = netPlayer('yayo', '甲');
    $other = netPlayer('yayo', '乙');
    $fish = Fish::factory()->create();
    netAt($other, $fish, '2026-11-29 08:00:00');

    releaseFromNet($player, $fish->id)->assertRedirect();

    expect(netFishIds($other))->toBe([$fish->id]);
});

// #247 AC 1：收進圖鑑不再讓魚離開網袋（#243 AC 2 前半拿掉）

it('#247 AC 1 收進圖鑑（有寫、沒寫都一樣）：網袋不變', function (bool $written) {
    $player = netPlayer('yayo');
    $fish = Fish::factory()->create();
    netAt($player, $fish, '2026-11-29 08:00:00');
    if ($written) {
        FishTribeResponse::create(['user_id' => $player->id, 'fish_id' => $fish->id, 'tribe' => 'yayo', 'food_category' => 'oyod']);
    }

    test()->actingAs($player)->post("/island/collection/{$fish->id}")->assertSessionHasNoErrors();

    expect(netFishIds($player))->toBe([$fish->id])
        ->and(IslandCollectedFish::where('fish_id', $fish->id)->exists())->toBeTrue();
})->with(['有寫' => [true], '沒寫' => [false]]);

it('#243 魚被硬刪除：網袋那一筆跟著刪除', function () {
    $player = netPlayer();
    $fish = Fish::factory()->create();
    netAt($player, $fish, '2026-11-29 08:00:00');

    $fish->forceDelete();

    expect(IslandNetFish::count())->toBe(0);
});

// AC 3：主畫面帶網袋清單

function netHomeProps(User $user): array
{
    return test()->actingAs($user)->get('/island')->assertOk()->inertiaProps();
}

it('#243 /island 帶網袋：依放進的時間排（同時間依編號），不列軟刪除的魚', function () {
    $player = netPlayer();
    [$a, $b, $c] = Fish::factory()->count(3)->create()->all();
    netAt($player, $b, '2026-11-29 08:00:00');
    netAt($player, $c, '2026-11-29 09:00:00');
    netAt($player, $a, '2026-11-29 08:00:00');
    $c->delete();

    expect(netHomeProps($player)['net'])->toBe([$b->id, $a->id]);
});

it('#247 AC 4 /island 的網袋一格一筆：同一條魚可出現多次，依放進的時間、同時間依編號排', function () {
    $player = netPlayer();
    [$a, $b] = Fish::factory()->count(2)->create()->all();
    netAt($player, $a, '2026-11-29 09:00:00');
    netAt($player, $b, '2026-11-29 08:00:00');
    netAt($player, $a, '2026-11-29 08:00:00');

    expect(netHomeProps($player)['net'])->toBe([$b->id, $a->id, $a->id]);
});

it('#243 /island 的網袋只有自己角色的；沒放過是空的', function () {
    $player = netPlayer('yayo', '甲');
    $other = netPlayer('yayo', '乙');
    netAt($other, Fish::factory()->create(), '2026-11-29 08:00:00');

    expect(netHomeProps($player)['net'])->toBe([]);
});
