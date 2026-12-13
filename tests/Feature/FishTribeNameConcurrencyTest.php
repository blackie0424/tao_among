<?php

use App\Models\Fish;
use App\Models\FishAudio;
use App\Models\FishTribeName;
use Illuminate\Foundation\Testing\DatabaseTruncation;
use Illuminate\Support\Facades\DB;

uses(DatabaseTruncation::class);

// #350：兩個程序同時寫入同一條魚的名稱、部落名稱、錄音，所有入口都先鎖魚（再鎖錄音），鎖後重讀再驗證。
// 做法同 #243：兩個程序同時開始（工具見 tests/Pest.php），MySQL 才有列鎖。
// 後到的請求如果被驗證擋下（名稱已不存在等）算正常結果，所以包 try/catch；最後只看資料是否一致。

afterEach(function () {
    if (DB::getDriverName() === 'mysql') {
        DB::table('fish_audio_uploads')->delete();
        DB::table('fish_audios')->delete();
        DB::table('fish_name_backups')->delete();
        DB::table('fish_tribe_names')->delete();
    }
    deleteConcurrentTestRows();
});

function tolerant(string $code): string
{
    return 'try { '.$code.' } catch (Illuminate\Validation\ValidationException|InvalidArgumentException $e) {}';
}

it('同時改部落名稱的字、又把錄音改派到同一個名稱：錄音最後都跟著新名稱，不會留在已消失的舊名稱', function () {
    skipUnlessMysqlProcesses();
    $fish = Fish::factory()->create(['name' => 'Rahet']);
    $row = FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Mavaheng']);
    $audio = FishAudio::factory()->create(['fish_id' => $fish->id, 'locate' => 'yayo', 'spoken_name' => 'Mavaheng']);

    $rename = sprintf("app(App\\Services\\FishTribeNameService::class)->rename(%d, %d, 'Mavaheng', 'Rahet');", $fish->id, $row->id);
    $assign = sprintf("app(App\\Services\\FishAudioRecordingService::class)->assignName(App\\Models\\FishAudio::findOrFail(%d), 'Mavaheng', 'yayo');", $audio->id);
    runConcurrentWorkers([tolerant($rename), tolerant($assign)]);

    expect($audio->fresh()->spoken_name)->toBe('Rahet');
    expect(FishTribeName::where('fish_id', $fish->id)->pluck('name')->all())->toBe(['Rahet']);
});

it('同時把同一組的兩段錄音設為主要發音：這一組只剩一段主要發音', function () {
    skipUnlessMysqlProcesses();
    $fish = Fish::factory()->create(['name' => 'Rahet']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Rahet']);
    $a = FishAudio::factory()->create(['fish_id' => $fish->id, 'locate' => 'yayo', 'spoken_name' => 'Rahet', 'is_primary' => false]);
    $b = FishAudio::factory()->create(['fish_id' => $fish->id, 'locate' => 'yayo', 'spoken_name' => 'Rahet', 'is_primary' => false]);

    $set = fn (FishAudio $audio) => sprintf('app(App\\Services\\FishAudioRecordingService::class)->setPrimary(App\\Models\\FishAudio::findOrFail(%d));', $audio->id);
    runConcurrentWorkers([tolerant($set($a)), tolerant($set($b))]);

    expect(FishAudio::where('fish_id', $fish->id)->where('is_primary', true)->count())->toBe(1);
});

it('同時把同一個舊名稱歸到同一個部落：只有一筆部落名稱', function () {
    skipUnlessMysqlProcesses();
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);

    $classify = sprintf("app(App\\Services\\FishTribeNameService::class)->classify(%d, 'Bb', ['yayo']);", $fish->id);
    runConcurrentWorkers([tolerant($classify), tolerant($classify)]);

    expect(FishTribeName::where('fish_id', $fish->id)->where('tribe', 'yayo')->where('name', 'Bb')->count())->toBe(1);
});

it('同時新增同一個部落名稱：只有一筆，另一個回「已存在」', function () {
    skipUnlessMysqlProcesses();
    $fish = Fish::factory()->create(['name' => 'Rahet']);

    $add = sprintf("app(App\\Services\\FishTribeNameService::class)->add(%d, 'yayo', 'Mavaheng');", $fish->id);
    runConcurrentWorkers([tolerant($add), tolerant($add)]);

    expect(FishTribeName::where('fish_id', $fish->id)->count())->toBe(1);
});
