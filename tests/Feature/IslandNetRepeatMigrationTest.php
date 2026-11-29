<?php

use App\Models\Fish;
use App\Models\IslandCharacter;
use App\Models\IslandCollectedFish;
use App\Models\IslandNetFish;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

// #247 AC 2、4：網袋拿掉「同一條魚只能一格」，上線時把網袋裡還不在圖鑑的魚補進圖鑑

function netRepeatMigration(): object
{
    return require base_path('database/migrations/2026_11_29_000002_allow_repeated_island_net_fish.php');
}

function netRepeatCharacter(): IslandCharacter
{
    return IslandCharacter::create(['user_id' => User::factory()->create()->id, 'name' => '阿海', 'tribe' => 'yayo']);
}

function netRow(IslandCharacter $character, Fish $fish, string $at): IslandNetFish
{
    return IslandNetFish::create(['island_character_id' => $character->id, 'fish_id' => $fish->id, 'netted_at' => $at]);
}

it('#247 AC 4 補資料：網袋裡不在圖鑑的魚補進圖鑑（收集時間＝放進時間），已在圖鑑的不變，網袋不變', function () {
    $migration = netRepeatMigration();
    $migration->down();
    $character = netRepeatCharacter();
    [$new, $known] = Fish::factory()->count(2)->create()->all();
    netRow($character, $new, '2026-11-29 08:00:00');
    netRow($character, $known, '2026-11-29 08:30:00');
    IslandCollectedFish::create(['island_character_id' => $character->id, 'fish_id' => $known->id, 'collected_at' => '2026-11-28 10:00:00']);

    $migration->up();

    expect(IslandCollectedFish::orderBy('fish_id')->get()->mapWithKeys(fn ($row) => [$row->fish_id => $row->collected_at->toDateTimeString()])->all())
        ->toBe([$new->id => '2026-11-29 08:00:00', $known->id => '2026-11-28 10:00:00'])
        ->and(IslandNetFish::count())->toBe(2);
});

it('#247 AC 4 同一條魚在網袋有好幾格：只補一筆，收集時間取最早的放進時間', function () {
    $migration = netRepeatMigration();
    $character = netRepeatCharacter();
    $fish = Fish::factory()->create();
    netRow($character, $fish, '2026-11-29 09:00:00');
    netRow($character, $fish, '2026-11-29 08:00:00');

    $migration->up();

    expect(IslandCollectedFish::count())->toBe(1)
        ->and(IslandCollectedFish::first()->collected_at->toDateTimeString())->toBe('2026-11-29 08:00:00');
});

it('#247 AC 2 拿掉唯一後：同一條魚可以放好幾格；再跑一次 up 不報錯、不多補', function () {
    $migration = netRepeatMigration();
    $character = netRepeatCharacter();
    $fish = Fish::factory()->create();
    netRow($character, $fish, '2026-11-29 08:00:00');
    netRow($character, $fish, '2026-11-29 08:00:00');

    $migration->up();
    $migration->up();

    expect(IslandNetFish::count())->toBe(2)
        ->and(IslandCollectedFish::count())->toBe(1);
});

it('#247 down 遇到同一條魚多格：不改任何東西、直接失敗並說明要先刪掉多的格', function () {
    $migration = netRepeatMigration();
    $character = netRepeatCharacter();
    $fish = Fish::factory()->create();
    netRow($character, $fish, '2026-11-29 08:00:00');
    netRow($character, $fish, '2026-11-29 09:00:00');

    expect(fn () => $migration->down())->toThrow(RuntimeException::class, '先把多的格刪掉');

    netRow($character, $fish, '2026-11-29 10:00:00');
    expect(IslandNetFish::count())->toBe(3);
});

it('#247 down 沒有多格：加回唯一，同一條魚不能再放第二格', function () {
    $migration = netRepeatMigration();
    $character = netRepeatCharacter();
    $fish = Fish::factory()->create();
    netRow($character, $fish, '2026-11-29 08:00:00');

    $migration->down();

    expect(fn () => netRow($character, $fish, '2026-11-29 09:00:00'))->toThrow(QueryException::class);
    $migration->up();
});
