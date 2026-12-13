<?php

use App\Models\Fish;
use App\Models\FishTribeName;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->actingAs(User::factory()->lineViewer()->create());
});

it('finds a fish by a tribe name on the list path (paginate)', function () {
    $fish = Fish::factory()->create(['name' => 'Rahet']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Mavaheng']);
    Fish::factory()->create(['name' => 'Other']);

    $this->get('/?name=vaHE')->assertInertia(fn ($page) => $page
        ->where('items', fn ($items) => collect($items)->pluck('name')->all() === ['Rahet']));
});

it('finds a fish by a tribe name on the search page path (applyNameFilter)', function () {
    $fish = Fish::factory()->create(['name' => 'Rahet']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Mavaheng']);
    Fish::factory()->create(['name' => 'Other']);

    $this->get('/search?name=vahe')->assertInertia(fn ($page) => $page
        ->where('fishs', fn ($fishs) => collect($fishs)->pluck('name')->all() === ['Rahet']));
});

it('still finds a fish by fish.name and lists it once even with several matching tribe names', function () {
    $fish = Fish::factory()->create(['name' => 'Rahet']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Rahet']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'iratay', 'name' => 'Rahet']);

    $this->get('/?name=rah')->assertInertia(fn ($page) => $page
        ->where('items', fn ($items) => collect($items)->pluck('name')->all() === ['Rahet']));
    $this->get('/search?name=rah')->assertInertia(fn ($page) => $page
        ->where('fishs', fn ($fishs) => collect($fishs)->pluck('name')->all() === ['Rahet']));
});

it('does not return tribe labels to the viewer in search results', function () {
    $fish = Fish::factory()->create(['name' => 'Rahet']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Mavaheng']);

    $json = $this->get('/?name=vahe')->getContent();

    expect($json)->not->toContain('tribeNames')->not->toContain('tribe_names');
});
