<?php

use App\Models\Fish;
use App\Models\FishTribeName;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

function tribeNameUser(string $role): User
{
    return match ($role) {
        'admin' => User::factory()->admin()->create(),
        'editor' => User::factory()->lineEditor()->create(),
        'viewer' => User::factory()->lineViewer()->create(),
        'guest' => User::factory()->lineGuest()->create(),
    };
}

function tribeNameRows(Fish $fish): array
{
    return FishTribeName::where('fish_id', $fish->id)->orderBy('id')->get(['tribe', 'name'])
        ->map(fn ($r) => [$r->tribe, $r->name])->all();
}

// ==================== AC 1：權限 ====================

it('lets editor and admin open the tribe names page', function (string $role) {
    $fish = Fish::factory()->create(['name' => 'Rahet']);
    $this->actingAs(tribeNameUser($role));

    $this->get("/fish/{$fish->id}/tribe-names")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Fish/TribeNames', false)->where('fish.id', $fish->id));
})->with(['admin', 'editor']);

it('forbids viewer and guest on every tribe name route without changing data', function (string $role) {
    $fish = Fish::factory()->create(['name' => 'Rahet']);
    $row = FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Rahet']);
    $this->actingAs(tribeNameUser($role));

    $this->get("/fish/{$fish->id}/tribe-names")->assertForbidden();
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Aa'])->assertForbidden();
    $this->post("/fish/{$fish->id}/tribe-names/main-name", ['tribe' => 'imowrod'])->assertForbidden();
    $this->put("/fish/{$fish->id}/tribe-names/{$row->id}", ['name' => 'Bb', 'current_name' => 'Rahet'])->assertForbidden();
    $this->delete("/fish/{$fish->id}/tribe-names/{$row->id}", ['current_name' => 'Rahet'])->assertForbidden();

    expect(tribeNameRows($fish))->toBe([['yayo', 'Rahet']]);
})->with(['viewer', 'guest']);

// ==================== AC 2：每部落零到多個名稱 ====================

it('lists names per tribe and leaves unset tribes empty', function () {
    $fish = Fish::factory()->create();
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Aa']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    $this->actingAs(tribeNameUser('editor'));

    $this->get("/fish/{$fish->id}/tribe-names")->assertInertia(fn (Assert $page) => $page
        ->where('tribes.yayo', fn ($names) => collect($names)->pluck('name')->all() === ['Aa', 'Bb'])
        ->where('tribes.imowrod', fn ($names) => collect($names)->isEmpty())
        ->has('tribes', count(config('fish_options.tribes'))));
});

it('allows several names in one tribe and rejects tribes outside the config', function () {
    $fish = Fish::factory()->create();
    $this->actingAs(tribeNameUser('editor'));

    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Aa'])->assertSessionHasNoErrors();
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Bb'])->assertSessionHasNoErrors();
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'nowhere', 'name' => 'Cc'])->assertSessionHasErrors('tribe');

    expect(tribeNameRows($fish))->toBe([['yayo', 'Aa'], ['yayo', 'Bb']]);
});

// ==================== AC 3：判重與驗證 ====================

it('rejects an exact duplicate in the same tribe but allows it in another tribe', function () {
    $fish = Fish::factory()->create();
    $this->actingAs(tribeNameUser('editor'));

    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Aa']);
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Aa'])
        ->assertSessionHasErrors(['name' => '這個名稱已存在']);
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'imowrod', 'name' => 'Aa'])->assertSessionHasNoErrors();

    expect(tribeNameRows($fish))->toBe([['yayo', 'Aa'], ['imowrod', 'Aa']]);
});

it('trims edge whitespace before comparing and treats case as different', function () {
    $fish = Fish::factory()->create();
    $this->actingAs(tribeNameUser('editor'));

    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => '  Aa　']);
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Aa'])->assertSessionHasErrors('name');
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'aa'])->assertSessionHasNoErrors();

    expect(tribeNameRows($fish))->toBe([['yayo', 'Aa'], ['yayo', 'aa']]);
});

it('rejects empty and too long names', function (string $name) {
    $fish = Fish::factory()->create();
    $this->actingAs(tribeNameUser('editor'));

    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => $name])->assertSessionHasErrors('name');

    expect(tribeNameRows($fish))->toBe([]);
})->with(['empty' => [''], 'spaces' => ['  　 '], 'too long' => [str_repeat('a', 256)]]);

it('keeps a name containing the separator as one record', function () {
    $fish = Fish::factory()->create();
    $this->actingAs(tribeNameUser('editor'));

    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Aa、Bb'])->assertSessionHasNoErrors();

    expect(tribeNameRows($fish))->toBe([['yayo', 'Aa、Bb']]);
});

it('accepts a name of exactly 255 characters', function () {
    $fish = Fish::factory()->create();
    $this->actingAs(tribeNameUser('editor'));

    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => str_repeat('a', 255)])->assertSessionHasNoErrors();

    expect(FishTribeName::where('fish_id', $fish->id)->count())->toBe(1);
});

// ==================== AC 4：用主要名稱 ====================

it('copies the main name into a tribe and does not follow later renames', function () {
    $fish = Fish::factory()->create(['name' => 'Rahet']);
    $this->actingAs(tribeNameUser('editor'));

    $this->post("/fish/{$fish->id}/tribe-names/main-name", ['tribe' => 'yayo'])->assertSessionHasNoErrors();
    $fish->update(['name' => 'Other']);

    expect(tribeNameRows($fish))->toBe([['yayo', 'Rahet']]);
});

it('refuses the main name shortcut when the name is empty, unknown or still has a separator', function (string $name) {
    $fish = Fish::factory()->create(['name' => $name]);
    $this->actingAs(tribeNameUser('editor'));

    $this->post("/fish/{$fish->id}/tribe-names/main-name", ['tribe' => 'yayo'])->assertSessionHasErrors('name');
    $this->get("/fish/{$fish->id}/tribe-names")->assertInertia(fn (Assert $page) => $page->where('canUseMainName', false));

    expect(tribeNameRows($fish))->toBe([]);
})->with(['empty' => [''], 'unknown' => ['我不知道'], 'legacy' => ['Aa、Bb']]);

it('refuses the main name shortcut when the tribe already has that name', function () {
    $fish = Fish::factory()->create(['name' => 'Rahet']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Rahet']);
    $this->actingAs(tribeNameUser('editor'));

    $this->post("/fish/{$fish->id}/tribe-names/main-name", ['tribe' => 'yayo'])
        ->assertSessionHasErrors(['name' => '這個名稱已存在']);

    expect(tribeNameRows($fish))->toBe([['yayo', 'Rahet']]);
});

// ==================== AC 5：改字、刪除與鎖後重驗 ====================

it('renames and deletes a tribe name', function () {
    $fish = Fish::factory()->create();
    $row = FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Aa']);
    $this->actingAs(tribeNameUser('editor'));

    $this->put("/fish/{$fish->id}/tribe-names/{$row->id}", ['name' => 'Bb', 'current_name' => 'Aa'])->assertSessionHasNoErrors();
    expect(tribeNameRows($fish))->toBe([['yayo', 'Bb']]);

    $this->delete("/fish/{$fish->id}/tribe-names/{$row->id}", ['current_name' => 'Bb'])->assertSessionHasNoErrors();
    expect(tribeNameRows($fish))->toBe([]);
});

it('rejects a rename or delete when the name was changed by someone else', function () {
    $fish = Fish::factory()->create();
    $row = FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Changed']);
    $this->actingAs(tribeNameUser('editor'));

    $this->put("/fish/{$fish->id}/tribe-names/{$row->id}", ['name' => 'Bb', 'current_name' => 'Aa'])
        ->assertSessionHasErrors(['name' => '這個名稱已被改掉或刪掉，請重新整理']);
    $this->delete("/fish/{$fish->id}/tribe-names/{$row->id}", ['current_name' => 'Aa'])
        ->assertSessionHasErrors(['name' => '這個名稱已被改掉或刪掉，請重新整理']);

    expect(tribeNameRows($fish))->toBe([['yayo', 'Changed']]);
});

it('rejects a rename or delete of a name that no longer exists', function () {
    $fish = Fish::factory()->create();
    $row = FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Aa']);
    $row->delete();
    $this->actingAs(tribeNameUser('editor'));

    $this->put("/fish/{$fish->id}/tribe-names/{$row->id}", ['name' => 'Bb', 'current_name' => 'Aa'])->assertSessionHasErrors('name');
    $this->delete("/fish/{$fish->id}/tribe-names/{$row->id}", ['current_name' => 'Aa'])->assertSessionHasErrors('name');

    expect(tribeNameRows($fish))->toBe([]);
});

it('rejects renaming into a name the tribe already has', function () {
    $fish = Fish::factory()->create();
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Aa']);
    $row = FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    $this->actingAs(tribeNameUser('editor'));

    $this->put("/fish/{$fish->id}/tribe-names/{$row->id}", ['name' => 'Aa', 'current_name' => 'Bb'])
        ->assertSessionHasErrors(['name' => '這個名稱已存在']);

    expect(tribeNameRows($fish))->toBe([['yayo', 'Aa'], ['yayo', 'Bb']]);
});

it('does not touch a name that belongs to another fish', function () {
    $fish = Fish::factory()->create();
    $other = Fish::factory()->create();
    $row = FishTribeName::create(['fish_id' => $other->id, 'tribe' => 'yayo', 'name' => 'Aa']);
    $this->actingAs(tribeNameUser('editor'));

    $this->delete("/fish/{$fish->id}/tribe-names/{$row->id}", ['current_name' => 'Aa'])->assertSessionHasErrors('name');

    expect(tribeNameRows($other))->toBe([['yayo', 'Aa']]);
});
