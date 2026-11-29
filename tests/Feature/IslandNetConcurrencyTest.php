<?php

use App\Models\Fish;
use App\Models\IslandCharacter;
use App\Models\IslandNetFish;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTruncation;

uses(DatabaseTruncation::class);

// #243 AC 1：網袋剩一格時兩個分頁同時放進不同的魚，只有一條成功（工具見 tests/Pest.php）。
// 兩個程序同時開始；先鎖到角色那一列的程序數完容量、放進去並提交後，另一個才數，看到已經滿了。

afterEach(fn () => deleteConcurrentTestRows());

it('#243 網袋剩一格時同時放進兩條：只有一條成功，網袋最多 3 條', function () {
    skipUnlessMysqlProcesses();
    $user = User::factory()->create();
    $character = IslandCharacter::create(['user_id' => $user->id, 'name' => '阿海', 'tribe' => 'yayo']);
    foreach (Fish::factory()->count(2)->create() as $fish) {
        IslandNetFish::create(['island_character_id' => $character->id, 'fish_id' => $fish->id, 'netted_at' => now()]);
    }
    [$third, $fourth] = Fish::factory()->count(2)->create()->all();

    $put = fn (Fish $fish) => sprintf(
        'App\Models\IslandCharacter::findOrFail(%d)->putInNet(App\Models\Fish::findOrFail(%d));',
        $character->id, $fish->id
    );
    runConcurrentWorkers([$put($third), $put($fourth)]);

    expect(IslandNetFish::where('island_character_id', $character->id)->count())->toBe(3);
});

// #247 AC 3：拿出時先鎖角色那一列再挑最早的一格，兩個程序不會挑到同一格。
it('#247 AC 3 同一條魚有兩格時同時拿出兩次：各拿一格，網袋空了', function () {
    skipUnlessMysqlProcesses();
    $user = User::factory()->create();
    $character = IslandCharacter::create(['user_id' => $user->id, 'name' => '阿海', 'tribe' => 'yayo']);
    $fish = Fish::factory()->create();
    foreach (range(1, 2) as $ignored) {
        IslandNetFish::create(['island_character_id' => $character->id, 'fish_id' => $fish->id, 'netted_at' => now()]);
    }

    $take = sprintf(
        'App\Models\IslandCharacter::findOrFail(%d)->takeFromNet(%d);',
        $character->id, $fish->id
    );
    runConcurrentWorkers([$take, $take]);

    expect(IslandNetFish::where('island_character_id', $character->id)->count())->toBe(0);
});

// #249：只剩 1 格時同時拿出兩次，後到的挑不到格子就不做事；兩個程序都正常結束（runConcurrentWorkers 檢查結束碼）。
it('#249 同一條魚只有 1 格時同時拿出兩次：剩 0 格，兩個請求都不報錯', function () {
    skipUnlessMysqlProcesses();
    $user = User::factory()->create();
    $character = IslandCharacter::create(['user_id' => $user->id, 'name' => '阿海', 'tribe' => 'yayo']);
    $fish = Fish::factory()->create();
    IslandNetFish::create(['island_character_id' => $character->id, 'fish_id' => $fish->id, 'netted_at' => now()]);

    $take = sprintf(
        'App\Models\IslandCharacter::findOrFail(%d)->takeFromNet(%d);',
        $character->id, $fish->id
    );
    runConcurrentWorkers([$take, $take]);

    expect(IslandNetFish::where('island_character_id', $character->id)->count())->toBe(0);
});
