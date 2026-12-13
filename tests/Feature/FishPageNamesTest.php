<?php

use App\Models\Fish;
use App\Models\FishTribeName;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

function pageFish(string $name, array $tribeNames = []): Fish
{
    $fish = Fish::factory()->create(['name' => $name]);
    foreach ($tribeNames as [$tribe, $text]) {
        FishTribeName::create(['fish_id' => $fish->id, 'tribe' => $tribe, 'name' => $text]);
    }

    return $fish;
}

// ==================== AC 17：魚頁名稱 ====================

it('lists the main name first, then the other legacy names, then tribe names, each text once', function () {
    $fish = pageFish('Aa、Bb', [['yayo', 'Bb'], ['imowrod', 'Bb'], ['yayo', 'Cc'], ['iratay', 'Aa']]);
    $this->actingAs(User::factory()->lineEditor()->create());

    $this->get("/fish/{$fish->id}")->assertInertia(fn (Assert $page) => $page
        ->where('fish.names', [
            ['name' => 'Aa', 'name_tribes' => ['iratay']],
            ['name' => 'Bb', 'name_tribes' => ['imowrod', 'yayo']],
            ['name' => 'Cc', 'name_tribes' => ['yayo']],
        ]));
});

it('falls back to the names split from fish.name when the fish has no tribe names', function () {
    $fish = pageFish(' Aa 、Bb、Aa');
    $this->actingAs(User::factory()->lineEditor()->create());

    $this->get("/fish/{$fish->id}")->assertInertia(fn (Assert $page) => $page
        ->where('fish.names', [['name' => 'Aa', 'name_tribes' => []], ['name' => 'Bb', 'name_tribes' => []]]));
});

it('keeps tribe names whose text is unknown to fish.name and a fish with an empty main name', function () {
    $fish = pageFish('', [['yayo', 'Only']]);
    $this->actingAs(User::factory()->lineEditor()->create());

    $this->get("/fish/{$fish->id}")->assertInertia(fn (Assert $page) => $page
        ->where('fish.names', [['name' => 'Only', 'name_tribes' => ['yayo']]]));
});

it('treats names that differ only by case as different names', function () {
    $fish = pageFish('Aa', [['yayo', 'aa']]);
    $this->actingAs(User::factory()->lineEditor()->create());

    $this->get("/fish/{$fish->id}")->assertInertia(fn (Assert $page) => $page
        ->where('fish.names', [['name' => 'Aa', 'name_tribes' => []], ['name' => 'aa', 'name_tribes' => ['yayo']]]));
});

// ==================== AC 18：部落標籤只給田調人員與管理者 ====================

it('shows tribe labels to editor and admin', function (string $state) {
    $fish = pageFish('Aa', [['yayo', 'Aa']]);
    $this->actingAs($state === 'admin' ? User::factory()->admin()->create() : User::factory()->lineEditor()->create());

    $this->get("/fish/{$fish->id}")->assertInertia(fn (Assert $page) => $page->where('fish.names.0.name_tribes', ['yayo']));
})->with(['admin', 'editor']);

it('does not send tribe labels to other users — they are removed from the response, not hidden in the front end', function (string $role) {
    $fish = pageFish('Aa', [['yayo', 'Aa'], ['imowrod', 'Bb']]);
    $this->actingAs(User::factory()->create(['role' => $role]));

    $response = $this->get("/fish/{$fish->id}");

    $response->assertInertia(fn (Assert $page) => $page->where('fish.names', [['name' => 'Aa'], ['name' => 'Bb']]));
    expect($response->getContent())->not->toContain('name_tribes');
})->with(['viewer']);
