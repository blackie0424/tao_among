<?php

use App\Contracts\StorageServiceInterface;
use App\Models\Fish;
use App\Models\FishAudio;
use App\Models\FishTribeName;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

const TRIBE_AUDIO_PENDING = '11111111-2222-3333-4444-555555555555.m4a';

beforeEach(function () {
    $this->user = User::factory()->create();
    $this->actingAs($this->user);
    $this->storage = $this->mock(StorageServiceInterface::class)->shouldIgnoreMissing();
    $this->storage->shouldReceive('getAudioFolder')->andReturn('audios');
    $this->storage->shouldReceive('copyObject')->andReturn(true);
    $this->storage->shouldReceive('delete')->andReturn(true);
    $this->storage->shouldReceive('fileSize')->andReturn(40_000);
});

function tribeFish(array $names, string $fishName = 'Rahet'): Fish
{
    $fish = Fish::factory()->create(['name' => $fishName, 'audio_filename' => null]);
    foreach ($names as [$tribe, $name]) {
        FishTribeName::create(['fish_id' => $fish->id, 'tribe' => $tribe, 'name' => $name]);
    }

    return $fish;
}

function tribeAudio(Fish $fish, ?string $tribe, ?string $name, bool $primary = false, ?string $file = null): FishAudio
{
    return FishAudio::factory()->create([
        'fish_id' => $fish->id, 'locate' => $tribe, 'spoken_name' => $name, 'is_primary' => $primary,
        'name' => $file ?? uniqid('a').'.m4a',
    ]);
}

function confirmTribeAudio($test, Fish $fish, string $tribe, ?string $name, bool $tribeMode = true)
{
    return $test->postJson("/prefix/api/fish/{$fish->id}/audio/confirm", [
        'filename' => TRIBE_AUDIO_PENDING, 'spoken_name' => $name, 'tribe' => $tribe, 'duration_ms' => 4000, 'tribe_mode' => $tribeMode,
    ]);
}

// ==================== AC 12：先選部落，名稱只能是該部落的名稱 ====================

it('saves a recording whose (tribe, name) is one of the fish tribe names', function () {
    $fish = tribeFish([['yayo', 'Mavaheng'], ['imowrod', 'Rahet']]);

    confirmTribeAudio($this, $fish, 'yayo', 'Mavaheng')->assertStatus(201);

    expect(FishAudio::where('fish_id', $fish->id)->first()->only(['locate', 'spoken_name']))->toBe(['locate' => 'yayo', 'spoken_name' => 'Mavaheng']);
});

it('rejects a name that belongs to another tribe, a made-up name, and a tribe without names', function (string $tribe, string $name, string $message) {
    $fish = tribeFish([['yayo', 'Mavaheng']]);

    confirmTribeAudio($this, $fish, $tribe, $name)
        ->assertStatus(422)
        ->assertJsonValidationErrors(['spoken_name' => $message]);

    expect(FishAudio::where('fish_id', $fish->id)->count())->toBe(0);
})->with([
    'name of another tribe' => ['imowrod', 'Mavaheng', '這個部落還沒有名稱，請先到部落名稱設定'],
    'made-up name' => ['yayo', 'Nothing', '這個部落沒有這個名稱，請重新選擇'],
]);

it('rejects a stale form: the tribe name was renamed or deleted after the form was opened', function () {
    $fish = tribeFish([['yayo', 'Mavaheng']]);
    FishTribeName::where('fish_id', $fish->id)->update(['name' => 'Renamed']);

    confirmTribeAudio($this, $fish, 'yayo', 'Mavaheng')->assertStatus(422)->assertJsonValidationErrors('spoken_name');
});

it('rejects a stale tribe-name form after the last tribe name was deleted, even if fish.name has the same text', function () {
    $fish = tribeFish([['yayo', 'Mavaheng']], 'Mavaheng');
    FishTribeName::where('fish_id', $fish->id)->delete();

    confirmTribeAudio($this, $fish, 'yayo', 'Mavaheng')
        ->assertStatus(422)
        ->assertJsonValidationErrors(['spoken_name' => '部落名稱已變更，請重新選擇']);
    // 沒有部落名稱的舊表單（沒有 tribe_mode）照舊規則
    confirmTribeAudio($this, $fish, 'yayo', 'Mavaheng', false)->assertStatus(201);
    expect(FishAudio::where('fish_id', $fish->id)->count())->toBe(1);
});

it('rejects an edit form that picked a tribe name after the last tribe name was deleted', function () {
    $fish = tribeFish([['yayo', 'Mavaheng']], 'Mavaheng');
    $audio = tribeAudio($fish, 'yayo', 'Mavaheng');
    FishTribeName::where('fish_id', $fish->id)->delete();

    $this->put("/fish/{$fish->id}/audio/{$audio->id}", ['tribe' => 'imowrod', 'name' => 'Mavaheng'])->assertSessionHasErrors('tribe');

    expect($audio->fresh()->locate)->toBe('yayo');
});

it('exposes the names of each tribe to the create form', function () {
    $fish = tribeFish([['yayo', 'Mavaheng'], ['yayo', 'Vaheng'], ['imowrod', 'Rahet']]);

    $this->get("/fish/{$fish->id}/audio/create")->assertInertia(fn (Assert $page) => $page
        ->where('tribeNames.yayo', ['Mavaheng', 'Vaheng'])
        ->where('tribeNames.imowrod', ['Rahet'])
        ->where('tribeNames.iratay', []));
});

// ==================== AC 13：沒有部落名稱的魚照舊 ====================

it('keeps the old rule for a fish without tribe names', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);

    confirmTribeAudio($this, $fish, 'iratay', 'Bb', false)->assertStatus(201);
    confirmTribeAudio($this, $fish, 'iratay', 'Zz', false)->assertStatus(422);
    $this->get("/fish/{$fish->id}/audio/create")->assertInertia(fn (Assert $page) => $page->where('tribeNames', null));
});

// ==================== AC 14：未對應 ====================

it('lists recordings that match no tribe name as unmatched, including blank tribe', function () {
    $fish = tribeFish([['yayo', 'Mavaheng']]);
    $ok = tribeAudio($fish, 'yayo', 'Mavaheng');
    $wrongTribe = tribeAudio($fish, 'imowrod', 'Mavaheng');
    $blank = tribeAudio($fish, null, 'Mavaheng');
    $noName = tribeAudio($fish, 'yayo', null);

    $this->get("/fish/{$fish->id}/audio-list")->assertInertia(fn (Assert $page) => $page
        ->where('tribeMode', true)
        ->where('audioGroups.0.tribe', 'yayo')
        ->where('audioGroups.0.name', 'Mavaheng')
        ->where('audioGroups.0.audios', fn ($a) => collect($a)->pluck('id')->all() === [$ok->id])
        ->where('unassignedAudios', fn ($a) => collect($a)->pluck('id')->sort()->values()->all() === collect([$wrongTribe->id, $blank->id, $noName->id])->sort()->values()->all()));
});

it('reassigns an unmatched recording to a tribe and name that exist, and does not guess', function () {
    $fish = tribeFish([['yayo', 'Mavaheng'], ['imowrod', 'Rahet']]);
    $audio = tribeAudio($fish, null, 'Mavaheng');

    $this->put("/fish/{$fish->id}/audio/{$audio->id}/name", ['name' => 'Rahet', 'tribe' => 'yayo'])->assertSessionHasErrors('name');
    expect($audio->fresh()->only(['locate', 'spoken_name']))->toBe(['locate' => null, 'spoken_name' => 'Mavaheng']);

    $this->put("/fish/{$fish->id}/audio/{$audio->id}/name", ['name' => 'Rahet', 'tribe' => 'imowrod'])->assertSessionHasNoErrors();
    expect($audio->fresh()->only(['locate', 'spoken_name']))->toBe(['locate' => 'imowrod', 'spoken_name' => 'Rahet']);
});

// ==================== AC 15：主要發音每（部落、名稱）一段 ====================

it('keeps one primary recording per (tribe, name): same name in two tribes does not interfere', function () {
    $fish = tribeFish([['yayo', 'Rahet'], ['imowrod', 'Rahet']]);
    $a = tribeAudio($fish, 'yayo', 'Rahet', true, 'a.m4a');
    $b = tribeAudio($fish, 'imowrod', 'Rahet', true, 'b.m4a');
    $c = tribeAudio($fish, 'yayo', 'Rahet', false, 'c.m4a');

    $this->put("/fish/{$fish->id}/audio/{$c->id}/set-base")->assertSessionHasNoErrors();

    expect($a->fresh()->is_primary)->toBeFalse();
    expect($c->fresh()->is_primary)->toBeTrue();
    expect($b->fresh()->is_primary)->toBeTrue();
    expect($fish->fresh()->audio_filename)->toBe('c.m4a');
});

it('allows a primary recording for a (tribe, name) group that matches no tribe name', function () {
    $fish = tribeFish([['yayo', 'Mavaheng']]);
    $audio = tribeAudio($fish, 'imowrod', 'Old', false, 'o.m4a');

    $this->put("/fish/{$fish->id}/audio/{$audio->id}/set-base")->assertSessionHasNoErrors();

    expect($audio->fresh()->is_primary)->toBeTrue();
});

it('allows a primary recording for a group with a blank or unknown tribe, one per (tribe, name)', function () {
    $fish = tribeFish([['yayo', 'Mavaheng']]);
    $a = tribeAudio($fish, null, 'Mavaheng', false, 'a.m4a');
    $b = tribeAudio($fish, null, 'Mavaheng', false, 'b.m4a');
    $other = tribeAudio($fish, 'yayo', 'Mavaheng', true, 'o.m4a');

    $this->put("/fish/{$fish->id}/audio/{$a->id}/set-base")->assertSessionHasNoErrors();
    $this->put("/fish/{$fish->id}/audio/{$b->id}/set-base")->assertSessionHasNoErrors();

    expect($a->fresh()->is_primary)->toBeFalse();
    expect($b->fresh()->is_primary)->toBeTrue();
    expect($other->fresh()->is_primary)->toBeTrue(); // 另一組不受影響
});

it('still refuses a primary recording that has no name', function () {
    $fish = tribeFish([['yayo', 'Mavaheng']]);
    $audio = tribeAudio($fish, 'yayo', null);

    $this->put("/fish/{$fish->id}/audio/{$audio->id}/set-base")->assertSessionHasErrors('audio');
});

// ==================== AC 16：狀態轉換 ====================

it('clears the primary mark when a recording is reassigned to another tribe or name, and leaves fish.audio_filename', function () {
    $fish = tribeFish([['yayo', 'Mavaheng'], ['imowrod', 'Mavaheng'], ['yayo', 'Vaheng']]);
    $fish->update(['audio_filename' => 'p.m4a']);
    $audio = tribeAudio($fish, 'yayo', 'Mavaheng', true, 'p.m4a');

    $this->put("/fish/{$fish->id}/audio/{$audio->id}/name", ['name' => 'Mavaheng', 'tribe' => 'imowrod'])->assertSessionHasNoErrors();
    expect($audio->fresh()->is_primary)->toBeFalse();

    FishAudio::whereKey($audio->id)->update(['is_primary' => true]);
    $this->put("/fish/{$fish->id}/audio/{$audio->id}", ['tribe' => 'imowrod', 'name' => 'Mavaheng'])->assertSessionHasNoErrors();
    expect($audio->fresh()->is_primary)->toBeTrue(); // 沒有改變

    $this->put("/fish/{$fish->id}/audio/{$audio->id}", ['tribe' => 'yayo', 'name' => 'Vaheng'])->assertSessionHasNoErrors();
    expect($audio->fresh()->only(['locate', 'spoken_name', 'is_primary']))->toBe(['locate' => 'yayo', 'spoken_name' => 'Vaheng', 'is_primary' => false]);
    expect($fish->fresh()->audio_filename)->toBe('p.m4a');
});

it('clears the primary mark when only the tribe is changed through updateTribe', function () {
    $fish = tribeFish([['yayo', 'Rahet'], ['imowrod', 'Rahet']]);
    $audio = tribeAudio($fish, 'yayo', 'Rahet', true);

    $this->put("/fish/{$fish->id}/audio/{$audio->id}", ['tribe' => 'imowrod'])->assertSessionHasNoErrors();

    expect($audio->fresh()->only(['locate', 'is_primary']))->toBe(['locate' => 'imowrod', 'is_primary' => false]);
});

it('renames recordings together with the tribe name and keeps the primary mark', function () {
    $fish = tribeFish([['yayo', 'Old']]);
    $row = FishTribeName::where('fish_id', $fish->id)->first();
    $audio = tribeAudio($fish, 'yayo', 'Old', true);
    $other = tribeAudio($fish, 'imowrod', 'Old', true); // 另一個部落同名：不跟著改

    $this->put("/fish/{$fish->id}/tribe-names/{$row->id}", ['name' => 'New', 'current_name' => 'Old'])->assertSessionHasNoErrors();

    expect($audio->fresh()->only(['spoken_name', 'is_primary']))->toBe(['spoken_name' => 'New', 'is_primary' => true]);
    expect($other->fresh()->spoken_name)->toBe('Old');
});

it('clears the primary mark of the renamed group when the target group already has a primary', function () {
    $fish = tribeFish([['yayo', 'Old']]);
    $row = FishTribeName::where('fish_id', $fish->id)->first();
    $moving = tribeAudio($fish, 'yayo', 'Old', true);
    $existing = tribeAudio($fish, 'yayo', 'New', true); // 還沒有對應的部落名稱（歸入未對應），但已有主要發音

    $this->put("/fish/{$fish->id}/tribe-names/{$row->id}", ['name' => 'New', 'current_name' => 'Old'])->assertSessionHasNoErrors();

    expect($moving->fresh()->only(['spoken_name', 'is_primary']))->toBe(['spoken_name' => 'New', 'is_primary' => false]);
    expect($existing->fresh()->is_primary)->toBeTrue();
});

it('keeps recordings and primary mark when a tribe name is deleted, and re-matches when it is added back', function () {
    $fish = tribeFish([['yayo', 'Mavaheng'], ['imowrod', 'Other']]);
    $row = FishTribeName::where('fish_id', $fish->id)->where('tribe', 'yayo')->first();
    $audio = tribeAudio($fish, 'yayo', 'Mavaheng', true);

    $this->delete("/fish/{$fish->id}/tribe-names/{$row->id}", ['current_name' => 'Mavaheng'])->assertSessionHasNoErrors();
    expect($audio->fresh()->only(['locate', 'spoken_name', 'is_primary']))->toBe(['locate' => 'yayo', 'spoken_name' => 'Mavaheng', 'is_primary' => true]);
    $this->get("/fish/{$fish->id}/audio-list")->assertInertia(fn (Assert $page) => $page
        ->where('unassignedAudios', fn ($a) => collect($a)->pluck('id')->all() === [$audio->id]));

    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Mavaheng'])->assertSessionHasNoErrors();
    $this->get("/fish/{$fish->id}/audio-list")->assertInertia(fn (Assert $page) => $page
        ->where('unassignedAudios', [])
        ->where('audioGroups', fn ($g) => collect($g)->contains(fn ($x) => $x['tribe'] === 'yayo' && $x['name'] === 'Mavaheng' && collect($x['audios'])->pluck('id')->all() === [$audio->id])));
});

it('renames recordings in the same transaction and rolls back if the tribe name change fails', function () {
    $fish = tribeFish([['yayo', 'Old']]);
    $row = FishTribeName::where('fish_id', $fish->id)->first();
    $audio = tribeAudio($fish, 'yayo', 'Old', true);

    // 名稱已被別人改掉：回錯誤，錄音也不動
    $this->put("/fish/{$fish->id}/tribe-names/{$row->id}", ['name' => 'New', 'current_name' => 'Stale'])->assertSessionHasErrors('name');

    expect($audio->fresh()->spoken_name)->toBe('Old');
});

it('keeps the primary mark when a tribe name is saved with the same text, or the same text after trimming', function (string $submitted) {
    $fish = tribeFish([['yayo', 'Old']]);
    $row = FishTribeName::where('fish_id', $fish->id)->first();
    $audio = tribeAudio($fish, 'yayo', 'Old', true);
    $backups = \App\Models\FishNameBackup::where('fish_id', $fish->id)->count();

    $this->put("/fish/{$fish->id}/tribe-names/{$row->id}", ['name' => $submitted, 'current_name' => 'Old'])->assertSessionHasNoErrors();

    expect($audio->fresh()->only(['spoken_name', 'is_primary']))->toBe(['spoken_name' => 'Old', 'is_primary' => true]);
    expect(\App\Models\FishNameBackup::where('fish_id', $fish->id)->count())->toBe($backups); // 沒有改就不備份
})->with(['same' => ['Old'], 'padded' => ['  Old　']]);
