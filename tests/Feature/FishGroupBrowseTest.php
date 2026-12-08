<?php

use App\Models\CaptureRecord;
use App\Models\Fish;
use App\Models\FishGroup;
use App\Models\TribalClassification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

const BROWSE_URL = '/?view=fish_groups';

function browseFish(string $name, ?FishGroup $group = null, array $attributes = []): Fish
{
    return Fish::factory()->create(['name' => $name, 'fish_group_id' => $group?->id, ...$attributes]);
}

function browseProps($response): array
{
    return $response->viewData('page')['props'];
}

function browseAsViewer($test): array
{
    $test->actingAs(User::factory()->lineViewer()->create());

    return browseProps($test->get(BROWSE_URL)->assertOk());
}

// ==================== 權限 ====================

it('sends group data to viewer, editor and admin on the fish_groups view', function (string $state) {
    $this->actingAs(User::factory()->{$state}()->create());
    $group = FishGroup::create(['name' => 'Alpha']);
    browseFish('a1', $group);

    $this->get(BROWSE_URL)
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Fishs', false)
            ->where('view', 'fish_groups')
            ->where('items', [])
            ->has('groups', 1)
            ->where('groups.0.name', 'Alpha'));
})->with(['lineViewer', 'lineEditor', 'admin']);

it('gives guest and visitors the public list without any group data', function () {
    $group = FishGroup::create(['name' => 'Alpha']);
    $fish = browseFish('a1', $group);
    browseClassify($fish, 'yayo', 'oyod', '去魚鱗');
    $this->actingAs(User::factory()->lineGuest()->create());

    $guestProps = browseProps($this->get(BROWSE_URL)->assertOk());
    auth()->logout();
    $visitorProps = browseProps($this->get(BROWSE_URL)->assertOk());

    foreach ([$guestProps, $visitorProps] as $props) {
        expect($props)->not->toHaveKeys(['groups', 'ungrouped', 'tribe_count']);
        expect(array_column($props['items'], 'name'))->toBe(['a1']);
    }
});

// ==================== 舊網址 ====================

it('redirects the old group page to the home group view with a 301, dropping other parameters', function (string $state) {
    if ($state !== 'visitor') {
        $this->actingAs(User::factory()->{$state}()->create());
    }

    $this->get('/fish-groups?by=same_name&x=1')->assertStatus(301)->assertRedirect('/?view=fish_groups');
})->with(['visitor', 'lineGuest', 'lineViewer', 'admin']);

// ==================== 看法選項 ====================

it('offers the group view with the number of groups that have fish, as a view on the home page', function () {
    $alpha = FishGroup::create(['name' => 'Alpha']);
    $beta = FishGroup::create(['name' => 'Beta']);
    FishGroup::create(['name' => 'Empty']);
    $gone = FishGroup::create(['name' => 'OnlyDeleted']);
    browseFish('a1', $alpha);
    browseFish('a2', $alpha);
    browseFish('b1', $beta);
    browseFish('d1', $gone)->delete();
    browseFish('loose');
    $this->actingAs(User::factory()->lineViewer()->create());

    $options = collect(browseProps($this->get('/'))['viewOptions'])->keyBy('key');

    expect($options['fish_groups'])->toBe([
        'key' => 'fish_groups',
        'label' => '依總稱分組',
        'hint' => '叫法相同或相近的魚放在一起',
        'count' => 2,
    ]);
    expect($options->keys()->all())->toBe(['fish_groups', 'alpha', 'all']);
});

it('hides the group view when no group has fish', function () {
    FishGroup::create(['name' => 'Empty']);
    browseFish('loose');
    $this->actingAs(User::factory()->lineViewer()->create());

    $keys = array_column(browseProps($this->get('/'))['viewOptions'], 'key');

    expect($keys)->not->toContain('fish_groups');
});

it('sends an empty group list and no group option when direct to the group view without any group', function () {
    FishGroup::create(['name' => 'Empty']);
    browseFish('loose');
    $this->actingAs(User::factory()->lineViewer()->create());

    $props = browseProps($this->get(BROWSE_URL));

    expect($props['view'])->toBe('fish_groups');
    expect($props['groups'])->toBe([]);
    expect(array_column($props['viewOptions'], 'key'))->not->toContain('fish_groups');
});

it('sends no group data on other views', function () {
    $group = FishGroup::create(['name' => 'Alpha']);
    browseFish('a1', $group);
    $this->actingAs(User::factory()->lineViewer()->create());

    expect(browseProps($this->get('/?view=alpha')))->not->toHaveKeys(['groups', 'ungrouped']);
});

it('ignores search filters on the group view', function () {
    $group = FishGroup::create(['name' => 'Alpha']);
    browseFish('a1', $group);
    browseFish('zzz');
    $this->actingAs(User::factory()->lineViewer()->create());

    $props = browseProps($this->get('/?view=fish_groups&name=zzz'));

    expect(array_column($props['groups'], 'name'))->toBe(['Alpha']);
    expect($props['items'])->toBe([]);
});

// ==================== AC 3：總稱列 ====================

it('lists only groups with live fish, sorted case-insensitively, with fish sorted by name', function () {
    $zeta = FishGroup::create(['name' => 'zeta']);
    $alpha = FishGroup::create(['name' => 'Alpha']);
    $beta = FishGroup::create(['name' => 'beta']);
    $empty = FishGroup::create(['name' => 'Aaa empty']);
    browseFish('Zz', $zeta);
    browseFish('mavaheng', $alpha);
    browseFish('Arayo', $alpha);
    browseFish('deleted one', $alpha)->delete();
    browseFish('ilek', $beta);

    $props = browseAsViewer($this);

    expect(array_column($props['groups'], 'name'))->toBe(['Alpha', 'beta', 'zeta']);
    expect(array_column($props['groups'], 'fish_count'))->toBe([2, 1, 1]);
    expect(array_column($props['groups'][0]['fish'], 'name'))->toBe(['Arayo', 'mavaheng']);
    expect(array_keys($props['groups'][0]['fish'][0]))->toBe(['id', 'name', 'image_url', 'tribal_classifications']);
    expect(collect($props['groups'])->pluck('id'))->not->toContain($empty->id);
});

it('drops a group whose only fish was deleted', function () {
    $group = FishGroup::create(['name' => 'Alpha']);
    browseFish('only', $group)->delete();

    expect(browseAsViewer($this)['groups'])->toBe([]);
});

it('uses the chosen capture record image, falling back to the fish image', function () {
    $group = FishGroup::create(['name' => 'Alpha']);
    $chosen = browseFish('chosen', $group, ['image' => 'fish-chosen.jpg']);
    $chosenRecord = CaptureRecord::factory()->create(['fish_id' => $chosen->id, 'image_path' => 'record-chosen.jpg']);
    $chosen->forceFill(['display_capture_record_id' => $chosenRecord->id])->save();
    browseFish('plain', $group, ['image' => 'fish-plain.jpg']);
    $trashed = browseFish('trashed', $group, ['image' => 'fish-trashed.jpg']);
    $trashedRecord = CaptureRecord::factory()->create(['fish_id' => $trashed->id, 'image_path' => 'record-trashed.jpg']);
    $trashed->forceFill(['display_capture_record_id' => $trashedRecord->id])->save();
    $trashedRecord->delete();

    $images = collect(browseAsViewer($this)['groups'][0]['fish'])->pluck('image_url', 'name');

    expect($images['chosen'])->toContain('record-chosen.jpg');
    expect($images['plain'])->toContain('fish-plain.jpg');
    expect($images['trashed'])->toContain('fish-trashed.jpg');
});

it('loads the page with a query count that does not grow with the number of fish', function () {
    $countQueries = function (): int {
        $this->actingAs(User::factory()->lineViewer()->create());
        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->get(BROWSE_URL)->assertOk();
        DB::disableQueryLog();

        return count(DB::getQueryLog());
    };
    $seed = function (int $perGroup): void {
        foreach (['G1', 'G2'] as $name) {
            $group = FishGroup::firstOrCreate(['name_key' => strtolower($name)], ['name' => $name]);
            for ($i = 0; $i < $perGroup; $i++) {
                $fish = browseFish("{$name}-{$i}-".uniqid(), $group);
                $record = CaptureRecord::factory()->create(['fish_id' => $fish->id]);
                $fish->forceFill(['display_capture_record_id' => $record->id])->save();
                browseClassify($fish, 'yayo', 'oyod', '去魚鱗');
            }
        }
        for ($i = 0; $i < $perGroup; $i++) {
            browseFish("loose-{$i}-".uniqid());
        }
    };

    $seed(1);
    $small = $countQueries();
    $seed(5);
    $large = $countQueries();

    expect($large)->toBe($small);
});

// ==================== AC 4：未分組 ====================

it('lists live ungrouped fish sorted by name', function () {
    $group = FishGroup::create(['name' => 'Alpha']);
    browseFish('grouped', $group);
    browseFish('sosowen');
    browseFish('Acipalapa');
    browseFish('removed')->delete();

    $props = browseAsViewer($this);

    expect(array_column($props['ungrouped'], 'name'))->toBe(['Acipalapa', 'sosowen']);
    expect(array_keys($props['ungrouped'][0]))->toBe(['id', 'name', 'image_url', 'tribal_classifications']);
});

it('returns empty groups and ungrouped lists when there is nothing to show', function () {
    $group = FishGroup::create(['name' => 'Alpha']);
    browseFish('grouped', $group);

    expect(browseAsViewer($this)['ungrouped'])->toBe([]);

    DB::table('fish')->update(['fish_group_id' => null]);

    $props = browseAsViewer($this);
    expect($props['groups'])->toBe([]);
    expect(array_column($props['ungrouped'], 'name'))->toBe(['grouped']);
});

// ==================== #325 AC 4：便利貼的部落分類 ====================

function browseClassify(Fish $fish, string $tribe, string $food, string $processing, ?string $notes = null): TribalClassification
{
    return TribalClassification::factory()->create([
        'fish_id' => $fish->id,
        'tribe' => $tribe,
        'food_category' => $food,
        'processing_method' => $processing,
        'notes' => $notes,
    ]);
}

it('sends only tribes with a recorded value, in config order, without notes', function () {
    $group = FishGroup::create(['name' => 'Alpha']);
    $fish = browseFish('arayo', $group);
    browseClassify($fish, 'iraraley', '', '剝皮', 'secret note');
    browseClassify($fish, 'ivalino', 'oyod', '去魚鱗', 'secret note');
    browseClassify($fish, 'imowrod', 'rahet', '');
    browseClassify($fish, 'iratay', '', '', 'only a note');
    browseClassify($fish, 'yayo', '?', '?');
    browseClassify($fish, 'iranmeilek', 'oyod', '不去魚鱗')->delete();

    $props = browseAsViewer($this);

    expect($props['tribe_count'])->toBe(6);
    expect($props['groups'][0]['fish'][0]['tribal_classifications'])->toBe([
        ['tribe' => 'ivalino', 'food_category' => 'oyod', 'processing_method' => '去魚鱗'],
        ['tribe' => 'imowrod', 'food_category' => 'rahet', 'processing_method' => ''],
        ['tribe' => 'yayo', 'food_category' => '?', 'processing_method' => '?'],
        ['tribe' => 'iraraley', 'food_category' => '', 'processing_method' => '剝皮'],
    ]);
});

it('sends an empty classification list for fish without records, grouped or not', function () {
    $group = FishGroup::create(['name' => 'Alpha']);
    browseFish('plain', $group);
    $loose = browseFish('loose');
    browseClassify($loose, 'yayo', '', '', 'only a note');

    $props = browseAsViewer($this);

    expect($props['groups'][0]['fish'][0]['tribal_classifications'])->toBe([]);
    expect($props['ungrouped'][0]['tribal_classifications'])->toBe([]);
});

it('sends all six tribes when every tribe has a record', function () {
    $loose = browseFish('loose');
    foreach (['yayo', 'iraraley', 'iratay', 'imowrod', 'iranmeilek', 'ivalino'] as $tribe) {
        browseClassify($loose, $tribe, 'oyod', '不去魚鱗');
    }

    $tribes = array_column(browseAsViewer($this)['ungrouped'][0]['tribal_classifications'], 'tribe');

    expect($tribes)->toBe(['ivalino', 'iranmeilek', 'imowrod', 'iratay', 'yayo', 'iraraley']);
});
