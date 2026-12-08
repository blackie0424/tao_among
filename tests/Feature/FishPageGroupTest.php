<?php

use App\Models\CaptureRecord;
use App\Models\Fish;
use App\Models\FishGroup;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function () {
    // 魚頁會查 Supabase 檔案是否存在；回 404 讓服務回退原檔連結，避免真的打網路
    Http::fake(['*' => Http::response('', 404)]);
});

function fishPageGroupFish(string $name, ?FishGroup $group = null, array $attributes = []): Fish
{
    return Fish::factory()->create(['name' => $name, 'fish_group_id' => $group?->id, ...$attributes]);
}

function fishPageGroupProps($test, Fish $fish): array
{
    return $test->get("/fish/{$fish->id}")->assertOk()->viewData('page')['props'];
}

// ==================== AC 1：所屬總稱與同組其他魚 ====================

it('sends the group id, name and the other fish of the group', function () {
    $this->actingAs(User::factory()->lineViewer()->create());
    $group = FishGroup::create(['name' => 'Alpha']);
    $current = fishPageGroupFish('current', $group);
    $other = fishPageGroupFish('other', $group);
    fishPageGroupFish('elsewhere', FishGroup::create(['name' => 'Beta']));
    fishPageGroupFish('loose');

    $this->get("/fish/{$current->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Fish', false)
            ->where('fishGroup.id', $group->id)
            ->where('fishGroup.name', 'Alpha')
            ->has('fishGroup.fish', 1)
            ->where('fishGroup.fish.0.id', $other->id)
            ->where('fishGroup.fish.0.name', 'other'));
});

it('leaves out the current fish and soft-deleted fish and counts only the rest', function () {
    $this->actingAs(User::factory()->lineViewer()->create());
    $group = FishGroup::create(['name' => 'Alpha']);
    $current = fishPageGroupFish('current', $group);
    fishPageGroupFish('kept', $group);
    fishPageGroupFish('gone', $group)->delete();

    $names = collect(fishPageGroupProps($this, $current)['fishGroup']['fish'])->pluck('name')->all();

    expect($names)->toBe(['kept']);
});

it('sorts the other fish by name ignoring case', function () {
    $this->actingAs(User::factory()->lineViewer()->create());
    $group = FishGroup::create(['name' => 'Alpha']);
    $current = fishPageGroupFish('current', $group);
    foreach (['banana', 'Apple', 'cherry', 'Banana2'] as $name) {
        fishPageGroupFish($name, $group);
    }

    $names = collect(fishPageGroupProps($this, $current)['fishGroup']['fish'])->pluck('name')->all();

    expect($names)->toBe(['Apple', 'banana', 'Banana2', 'cherry']);
});

it('gives each other fish its display image url, position and scale', function () {
    $this->actingAs(User::factory()->lineViewer()->create());
    $group = FishGroup::create(['name' => 'Alpha']);
    $current = fishPageGroupFish('current', $group);
    $chosen = fishPageGroupFish('chosen', $group, ['image' => 'fish-chosen.jpg']);
    $record = CaptureRecord::factory()->create([
        'fish_id' => $chosen->id,
        'image_path' => 'record-chosen.jpg',
        'image_position' => '30% 70%',
        'image_scale' => 1.5,
    ]);
    $chosen->forceFill(['display_capture_record_id' => $record->id])->save();
    fishPageGroupFish('plain', $group, ['image' => 'fish-plain.jpg']);

    $fish = collect(fishPageGroupProps($this, $current)['fishGroup']['fish'])->keyBy('name');

    expect($fish['chosen']['image_url'])->toContain('record-chosen.jpg');
    expect($fish['chosen']['display_image_position'])->toBe('30% 70%');
    expect($fish['chosen']['display_image_scale'])->toEqual(1.5);
    expect($fish['plain']['image_url'])->toContain('fish-plain.jpg');
    expect($fish['plain']['display_image_position'])->toBeNull();
    expect($fish['plain']['display_image_scale'])->toBeNull();
});

it('sends an empty list when the current fish is the only one in its group', function () {
    $this->actingAs(User::factory()->lineViewer()->create());
    $group = FishGroup::create(['name' => 'Alpha']);
    $current = fishPageGroupFish('current', $group);

    $this->get("/fish/{$current->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('fishGroup.name', 'Alpha')
            ->where('fishGroup.fish', []));
});

// ==================== AC 2：未分組 ====================

it('sends a null group for a fish that is not in any group', function () {
    $this->actingAs(User::factory()->lineViewer()->create());
    $loose = fishPageGroupFish('loose');
    fishPageGroupFish('other-loose');

    $this->get("/fish/{$loose->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('fishGroup', null));
});

// ==================== AC 5：魚頁權限不變 ====================

it('shows the group to viewer, editor and admin', function (string $state) {
    $this->actingAs(User::factory()->{$state}()->create());
    $group = FishGroup::create(['name' => 'Alpha']);
    $current = fishPageGroupFish('current', $group);
    fishPageGroupFish('other', $group);

    $this->get("/fish/{$current->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('fishGroup.name', 'Alpha')->has('fishGroup.fish', 1));
})->with(['lineViewer', 'lineEditor', 'admin']);

it('keeps the fish page closed to guests and visitors', function () {
    $group = FishGroup::create(['name' => 'Alpha']);
    $current = fishPageGroupFish('current', $group);

    $this->get("/fish/{$current->id}")->assertRedirect();

    $this->actingAs(User::factory()->lineGuest()->create());
    $this->get("/fish/{$current->id}")->assertForbidden();
});
