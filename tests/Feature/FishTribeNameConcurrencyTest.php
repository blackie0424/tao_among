<?php

use App\Models\Fish;
use App\Models\FishAudio;
use App\Models\FishNameBackup;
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

// 「歸類」與「錄音改派」是兩個不同的寫入入口。兩個程序約同時開始（不保證兩種鎖真的交錯），
// 所以只驗證最後的資料一定是「其中一個先做、另一個後做」的某一種結果，不會出現第三種。
it('同時取消一個部落的歸類、又把錄音改派到那個部落：結果只會是兩種先後順序之一', function () {
    skipUnlessMysqlProcesses();
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'imowrod', 'name' => 'Bb']);
    $audio = FishAudio::factory()->create(['fish_id' => $fish->id, 'locate' => 'yayo', 'spoken_name' => 'Bb', 'is_primary' => true]);

    $unclassify = sprintf("app(App\\Services\\FishTribeNameService::class)->classify(%d, 'Bb', ['yayo']);", $fish->id);
    $reassign = sprintf("app(App\\Services\\FishAudioRecordingService::class)->assignName(App\\Models\\FishAudio::findOrFail(%d), 'Bb', 'imowrod');", $audio->id);
    runConcurrentWorkers([tolerant($unclassify), tolerant($reassign)]);

    $audio = $audio->fresh();
    $state = [$audio->locate, $audio->spoken_name, $audio->is_primary];
    // 改派先：錄音移到 imowrod、主要標記清除，之後 imowrod 的歸類被取消（歸入未對應）
    // 取消先：改派被擋下，錄音留在 yayo、主要標記保留
    expect([['imowrod', 'Bb', false], ['yayo', 'Bb', true]])->toContain($state);
    expect(FishTribeName::where('fish_id', $fish->id)->orderBy('tribe')->get(['tribe', 'name'])->map(fn ($r) => [$r->tribe, $r->name])->all())->toBe([['yayo', 'Bb']]);
    expect(FishNameBackup::where('fish_id', $fish->id)->count())->toBe(1); // 歸類只備份一次
});

it('同時新增一個部落的歸類、又把錄音改派到那個部落：結果只會是兩種先後順序之一', function () {
    skipUnlessMysqlProcesses();
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    $audio = FishAudio::factory()->create(['fish_id' => $fish->id, 'locate' => 'yayo', 'spoken_name' => 'Bb', 'is_primary' => true]);

    $classify = sprintf("app(App\\Services\\FishTribeNameService::class)->classify(%d, 'Bb', ['yayo', 'imowrod']);", $fish->id);
    $reassign = sprintf("app(App\\Services\\FishAudioRecordingService::class)->assignName(App\\Models\\FishAudio::findOrFail(%d), 'Bb', 'imowrod');", $audio->id);
    runConcurrentWorkers([tolerant($classify), tolerant($reassign)]);

    $audio = $audio->fresh();
    // 歸類先：改派成功，錄音在 imowrod、主要標記清除；改派先：被擋下（imowrod 還沒有這個名稱），錄音留在 yayo
    expect([['imowrod', 'Bb', false], ['yayo', 'Bb', true]])->toContain([$audio->locate, $audio->spoken_name, $audio->is_primary]);
    expect(FishTribeName::where('fish_id', $fish->id)->count())->toBe(2);
});
