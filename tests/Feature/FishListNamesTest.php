<?php

use App\Models\CaptureRecord;
use App\Models\Fish;
use App\Models\FishTribeName;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function listItems($response): array
{
    return $response->viewData('page')['props']['items'];
}

function listFish(string $name, array $tribeNames = []): Fish
{
    $fish = Fish::factory()->create(['name' => $name]);
    foreach ($tribeNames as [$tribe, $text]) {
        FishTribeName::create(['fish_id' => $fish->id, 'tribe' => $tribe, 'name' => $text]);
    }

    return $fish;
}

// ==================== AC 20：清單顯示所有名稱（不顯示部落） ====================

it('gives every list item all its names: main name first, then the other names, then tribe names, each text once', function () {
    listFish('Aa、Bb', [['yayo', 'Bb'], ['imowrod', 'Cc'], ['iratay', 'Cc']]);
    $this->actingAs(User::factory()->lineViewer()->create());

    $items = listItems($this->get('/'));

    expect($items)->toHaveCount(1);
    expect($items[0]['names'])->toBe(['Aa', 'Bb', 'Cc']);
    expect($items[0]['name'])->toBe('Aa、Bb'); // 欄位本身不變
});

it('keeps names that differ only by case apart and a fish without tribe names lists its split names', function () {
    listFish('Aa、aa');
    $this->actingAs(User::factory()->lineViewer()->create());

    expect(listItems($this->get('/'))[0]['names'])->toBe(['Aa', 'aa']);
});

it('carries the same names in every view', function (string $view) {
    $fish = listFish('Aa、Bb', [['yayo', 'Cc']]);
    CaptureRecord::factory()->create(['fish_id' => $fish->id, 'capture_method' => 'mamasi']);
    config(['fish_options.list_views.night.capture_methods' => ['mamasi'], 'fish_options.list_views.day.capture_methods' => ['mamasi']]);
    if ($view === 'same_name') {
        listFish('Aa、Bb', [['yayo', 'Cc']]);
    }
    $this->actingAs(User::factory()->lineViewer()->create());

    $items = listItems($this->get('/?view='.$view));

    // 名字一樣的看法要有兩條同名的魚才會成組
    expect($items)->toHaveCount($view === 'same_name' ? 2 : 1);
    expect($items[0]['names'])->toBe(['Aa', 'Bb', 'Cc']);
})->with(['all', 'night', 'day', 'alpha', 'same_name']);

it('carries the names on the next page of a cursor page', function () {
    foreach (range(1, 3) as $i) {
        listFish("N{$i}", [['yayo', "T{$i}"]]);
    }
    $this->actingAs(User::factory()->lineViewer()->create());

    $first = listItems($this->get('/?perPage=2'));
    $next = listItems($this->get('/?perPage=2&last_id='.end($first)['id']));

    expect(collect($first)->pluck('names')->all())->toBe([['N3', 'T3'], ['N2', 'T2']]);
    expect(collect($next)->pluck('names')->all())->toBe([['N1', 'T1']]);
});

it('finds a fish by a tribe name and shows all its names, without a separate match label', function () {
    listFish('Aa', [['yayo', 'Mavaheng']]);
    $this->actingAs(User::factory()->lineViewer()->create());

    $response = $this->get('/?name=vahe');
    $items = listItems($response);

    expect($items[0]['names'])->toBe(['Aa', 'Mavaheng']);
    expect(array_keys($items[0]))->not->toContain('matched_name');
});

it('does not send tribe labels in the list', function () {
    listFish('Aa', [['yayo', 'Mavaheng']]);
    $this->actingAs(User::factory()->lineEditor()->create());

    $json = json_encode(listItems($this->get('/')));

    expect($json)->not->toContain('yayo')->not->toContain('name_tribes');
});

// 清單的名稱不分角色（規格：清單不顯示部落，所以不需要依角色過濾）：訪客、guest、一般使用者、田調人員看到的名稱一樣
it('gives visitors, guests and every other role the same names, including a name already removed from fish.name', function (?string $role) {
    $fish = listFish('Aa、Bb', [['yayo', 'Bb'], ['imowrod', 'Cc']]);
    // Bb 已經從魚名移除（部落名稱還在）
    $fish->update(['name' => 'Aa']);
    if ($role !== null) {
        $this->actingAs(User::factory()->create(['role' => $role]));
    }

    $items = listItems($this->get('/'));

    expect($items[0]['names'])->toBe(['Aa', 'Cc', 'Bb']);
    expect(json_encode($items))->not->toContain('yayo')->not->toContain('imowrod')->not->toContain('name_tribes');
})->with([null, 'guest', 'viewer', 'editor', 'admin']);
