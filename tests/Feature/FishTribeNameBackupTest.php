<?php

use App\Models\Fish;
use App\Models\FishNameBackup;
use App\Models\FishTribeName;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

function legacyEditor(): User
{
    return User::factory()->lineEditor()->create();
}

function previewTokenOf($test, Fish $fish, FishNameBackup $backup): string
{
    return $test->getJson("/fish/{$fish->id}/tribe-names/backups/{$backup->id}/preview")->json('token');
}

function namesOf(Fish $fish): array
{
    // 在 PHP 排序（strcmp，大小寫有別）：MySQL 的 ORDER BY 不分大小寫，同字不同大小寫的順序不固定
    $rows = FishTribeName::where('fish_id', $fish->id)->get(['tribe', 'name'])
        ->map(fn ($r) => [$r->tribe, $r->name])->all();
    usort($rows, fn ($a, $b) => strcmp($a[0].'|'.$a[1], $b[0].'|'.$b[1]));

    return $rows;
}

// ==================== AC 6：舊名稱清單 ====================

it('lists legacy names (everything after the first) with the tribes they are classified into', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb、Cc']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'imowrod', 'name' => 'Bb']);
    $this->actingAs(legacyEditor());

    $this->get("/fish/{$fish->id}/tribe-names")->assertInertia(fn (Assert $page) => $page
        ->where('legacyNames', [
            ['name' => 'Bb', 'tribes' => ['imowrod', 'yayo']],
            ['name' => 'Cc', 'tribes' => []],
        ]));
});

it('shows no legacy section when fish.name has a single name', function () {
    $fish = Fish::factory()->create(['name' => 'Aa']);
    $this->actingAs(legacyEditor());

    $this->get("/fish/{$fish->id}/tribe-names")->assertInertia(fn (Assert $page) => $page->where('legacyNames', []));
});

// ==================== AC 7：歸類只新增部落名稱 ====================

it('classifies a legacy name into tribes without touching fish.name', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    $this->actingAs(legacyEditor());

    $this->post("/fish/{$fish->id}/tribe-names/classify", ['name' => 'Bb', 'tribes' => ['yayo', 'imowrod']])
        ->assertSessionHasNoErrors();

    expect(namesOf($fish))->toBe([['imowrod', 'Bb'], ['yayo', 'Bb']]);
    expect($fish->fresh()->name)->toBe('Aa、Bb');
});

it('adds and removes tribes on later classification and ignores tribes already set', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    $this->actingAs(legacyEditor());

    $this->post("/fish/{$fish->id}/tribe-names/classify", ['name' => 'Bb', 'tribes' => ['yayo', 'iratay']])->assertSessionHasNoErrors();
    expect(namesOf($fish))->toBe([['iratay', 'Bb'], ['yayo', 'Bb']]);

    $this->post("/fish/{$fish->id}/tribe-names/classify", ['name' => 'Bb', 'tribes' => ['iratay']])->assertSessionHasNoErrors();
    expect(namesOf($fish))->toBe([['iratay', 'Bb']]);
});

it('rejects classifying a name that is not a legacy name', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    $this->actingAs(legacyEditor());

    $this->post("/fish/{$fish->id}/tribe-names/classify", ['name' => 'Aa', 'tribes' => ['yayo']])->assertSessionHasErrors('name');
    $this->post("/fish/{$fish->id}/tribe-names/classify", ['name' => 'Zz', 'tribes' => ['yayo']])->assertSessionHasErrors('name');
    $this->post("/fish/{$fish->id}/tribe-names/classify", ['name' => 'Bb', 'tribes' => ['nowhere']])->assertSessionHasErrors('tribe');

    expect(namesOf($fish))->toBe([]);
});

it('finds fish that still hold legacy names by searching the separator', function () {
    Fish::factory()->create(['name' => 'Aa、Bb']);
    Fish::factory()->create(['name' => 'Cc']);
    $this->actingAs(legacyEditor());

    $this->get('/search?name='.urlencode('、'))->assertInertia(fn (Assert $page) => $page
        ->where('fishs', fn ($fishs) => collect($fishs)->pluck('name')->all() === ['Aa、Bb']));
});

// ==================== AC 8：備份與還原 ====================

it('keeps a backup before each write and only the latest five', function () {
    $fish = Fish::factory()->create(['name' => 'Rahet']);
    $this->actingAs(legacyEditor());

    foreach (['A1', 'A2', 'A3', 'A4', 'A5', 'A6'] as $name) {
        $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => $name]);
    }

    $backups = FishNameBackup::where('fish_id', $fish->id)->orderBy('id')->get();
    expect($backups)->toHaveCount(5);
    // 最舊那份（還沒有任何名稱）已被擠掉；最新一份是新增 A6 之前的狀態（A1–A5）
    expect(collect($backups->last()->tribe_names)->pluck('name')->sort()->values()->all())->toBe(['A1', 'A2', 'A3', 'A4', 'A5']);
    expect(collect($backups->first()->tribe_names)->pluck('name')->all())->toBe(['A1']);
});

it('backs up fish.name and tribe names before classify, rename, delete and main name change', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    $row = FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    $this->actingAs(legacyEditor());

    $this->post("/fish/{$fish->id}/tribe-names/classify", ['name' => 'Bb', 'tribes' => ['yayo', 'iratay']]);
    $this->put("/fish/{$fish->id}/tribe-names/{$row->id}", ['name' => 'Cc', 'current_name' => 'Bb']);
    $this->delete("/fish/{$fish->id}/tribe-names/{$row->id}", ['current_name' => 'Cc']);
    $this->put("/fish/{$fish->id}/name", ['name' => 'Aa、Bb、Dd']);

    $backups = FishNameBackup::where('fish_id', $fish->id)->orderBy('id')->get();
    expect($backups)->toHaveCount(4);
    expect($backups[0]->fish_name)->toBe('Aa、Bb');
    expect(collect($backups[0]->tribe_names)->map(fn ($r) => [$r['tribe'], $r['name']])->all())->toBe([['yayo', 'Bb']]);
    expect($backups[3]->fish_name)->toBe('Aa、Bb');
});

it('restores to the state before a backup in one transaction and keeps recordings untouched', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    $audio = \App\Models\FishAudio::factory()->create(['fish_id' => $fish->id, 'locate' => 'yayo', 'spoken_name' => 'Bb']);
    $this->actingAs(legacyEditor());

    $this->post("/fish/{$fish->id}/tribe-names/classify", ['name' => 'Bb', 'tribes' => ['iratay']]);
    $this->put("/fish/{$fish->id}/name", ['name' => 'Aa、Bb、Dd']);
    $backup = FishNameBackup::where('fish_id', $fish->id)->orderBy('id')->first();

    $token = previewTokenOf($this, $fish, $backup);

    $this->post("/fish/{$fish->id}/tribe-names/backups/{$backup->id}/restore", ['preview_token' => $token])->assertSessionHasNoErrors();

    expect($fish->fresh()->name)->toBe('Aa、Bb');
    expect(namesOf($fish))->toBe([['yayo', 'Bb']]);
    expect($audio->fresh()->only(['locate', 'spoken_name']))->toBe(['locate' => 'yayo', 'spoken_name' => 'Bb']);
});

it('previews the added, removed and changed names before restoring', function () {
    $fish = Fish::factory()->create(['name' => 'Aa']);
    $this->actingAs(legacyEditor());
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Old']);
    $this->put("/fish/{$fish->id}/name", ['name' => 'Bb']);
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'iratay', 'name' => 'New']);
    $backup = FishNameBackup::where('fish_id', $fish->id)->orderBy('id')->skip(1)->first(); // 改主要名稱之前

    $this->getJson("/fish/{$fish->id}/tribe-names/backups/{$backup->id}/preview")
        ->assertOk()
        ->assertJson([
            'fish_name' => ['from' => 'Bb', 'to' => 'Aa'],
            'add' => [],
            'remove' => [['tribe' => 'iratay', 'name' => 'New']],
        ])
        ->assertJsonStructure(['token']);
});

it('leaves everything unchanged when a restore fails midway', function () {
    $fish = Fish::factory()->create(['name' => 'Aa']);
    $this->actingAs(legacyEditor());
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Old']);
    $this->put("/fish/{$fish->id}/name", ['name' => 'Bb']);
    $backup = FishNameBackup::where('fish_id', $fish->id)->orderBy('id')->first();
    $backup->update(['tribe_names' => [['tribe' => 'yayo', 'name' => 'Ok'], ['tribe' => 'bad-tribe', 'name' => 'X']]]);

    $this->post("/fish/{$fish->id}/tribe-names/backups/{$backup->id}/restore", ['preview_token' => 'x'])->assertSessionHasErrors();

    expect($fish->fresh()->name)->toBe('Bb');
    expect(namesOf($fish))->toBe([['yayo', 'Old']]);
});

it('refuses to restore a backup of another fish', function () {
    $fish = Fish::factory()->create(['name' => 'Aa']);
    $other = Fish::factory()->create(['name' => 'Zz']);
    $this->actingAs(legacyEditor());
    $this->post("/fish/{$other->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'X']);
    $backup = FishNameBackup::where('fish_id', $other->id)->first();

    $this->post("/fish/{$fish->id}/tribe-names/backups/{$backup->id}/restore", ['preview_token' => 'x'])->assertSessionHasErrors();
    $this->getJson("/fish/{$fish->id}/tribe-names/backups/{$backup->id}/preview")->assertStatus(422);

    expect($fish->fresh()->name)->toBe('Aa');
});

it('forbids viewer and guest on classify and restore', function (string $role) {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    $this->actingAs($role === 'viewer' ? User::factory()->lineViewer()->create() : User::factory()->lineGuest()->create());

    $this->post("/fish/{$fish->id}/tribe-names/classify", ['name' => 'Bb', 'tribes' => ['yayo']])->assertForbidden();
    $this->post("/fish/{$fish->id}/tribe-names/backups/1/restore")->assertForbidden();
    $this->getJson("/fish/{$fish->id}/tribe-names/backups/1/preview")->assertForbidden();

    expect(namesOf($fish))->toBe([]);
})->with(['viewer', 'guest']);

// ==================== AC 11：主要名稱編輯 ====================

it('only allows a separator in the main name while the fish still has one', function () {
    $legacy = Fish::factory()->create(['name' => 'Aa、Bb']);
    $clean = Fish::factory()->create(['name' => 'Aa']);
    $this->actingAs(legacyEditor());

    $this->put("/fish/{$legacy->id}/name", ['name' => 'Aa、Bb、Cc'])->assertSessionHasNoErrors();
    $this->put("/fish/{$clean->id}/name", ['name' => 'Aa、Bb'])->assertSessionHasErrors('name');

    expect($legacy->fresh()->name)->toBe('Aa、Bb、Cc');
    expect($clean->fresh()->name)->toBe('Aa');
});

it('does not change tribe names or recordings when the main name changes', function () {
    $fish = Fish::factory()->create(['name' => 'Aa']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Aa']);
    $this->actingAs(legacyEditor());

    $this->put("/fish/{$fish->id}/name", ['name' => 'Zz'])->assertSessionHasNoErrors();

    expect($fish->fresh()->name)->toBe('Zz');
    expect(namesOf($fish))->toBe([['yayo', 'Aa']]);
});

it('refuses to restore without a preview token', function () {
    $fish = Fish::factory()->create(['name' => 'Aa']);
    $this->actingAs(legacyEditor());
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Old']);
    $backup = FishNameBackup::where('fish_id', $fish->id)->first();

    $this->post("/fish/{$fish->id}/tribe-names/backups/{$backup->id}/restore")->assertSessionHasErrors('preview_token');

    expect(namesOf($fish))->toBe([['yayo', 'Old']]);
});

it('asks for a new preview when data changed after the user previewed', function () {
    $fish = Fish::factory()->create(['name' => 'Aa']);
    $this->actingAs(legacyEditor());
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Old']);
    $backup = FishNameBackup::where('fish_id', $fish->id)->first();
    $token = previewTokenOf($this, $fish, $backup);

    // 預覽之後，另一個人又新增了一個名稱
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'iratay', 'name' => 'Late']);

    $this->post("/fish/{$fish->id}/tribe-names/backups/{$backup->id}/restore", ['preview_token' => $token])
        ->assertSessionHasErrors(['backup' => '資料在你預覽後有變動，請重新預覽再確認']);

    expect(namesOf($fish))->toBe([['iratay', 'Late'], ['yayo', 'Old']]);
});

it('shows an error when the backup was pushed out by newer backups', function () {
    $fish = Fish::factory()->create(['name' => 'Aa']);
    $this->actingAs(legacyEditor());
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'A0']);
    $backup = FishNameBackup::where('fish_id', $fish->id)->first();
    $token = previewTokenOf($this, $fish, $backup);
    foreach (['A1', 'A2', 'A3', 'A4', 'A5'] as $name) {
        $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => $name]);
    }

    $this->post("/fish/{$fish->id}/tribe-names/backups/{$backup->id}/restore", ['preview_token' => $token])
        ->assertSessionHasErrors(['backup' => '找不到這份備份（可能已被新的備份擠掉）']);

    expect(namesOf($fish))->toHaveCount(6);
});

it('rolls back fish.name, tribe names and backups when a restore fails after writing', function () {
    $fish = Fish::factory()->create(['name' => 'Aa']);
    $this->actingAs(legacyEditor());
    $this->post("/fish/{$fish->id}/tribe-names", ['tribe' => 'yayo', 'name' => 'Old']);
    $this->put("/fish/{$fish->id}/name", ['name' => 'Bb']);
    $backup = FishNameBackup::where('fish_id', $fish->id)->orderBy('id')->first();
    // 第一筆能寫入，第二筆名稱是 null 會讓資料庫拒絕：失敗發生在已經寫入之後
    $backup->update(['tribe_names' => [['tribe' => 'imowrod', 'name' => 'Written'], ['tribe' => 'yayo', 'name' => null]]]);
    $token = previewTokenOf($this, $fish, $backup);
    $backupsBefore = FishNameBackup::where('fish_id', $fish->id)->pluck('id')->all();

    $this->post("/fish/{$fish->id}/tribe-names/backups/{$backup->id}/restore", ['preview_token' => $token])
        ->assertSessionHasErrors(['backup' => '還原失敗，資料沒有任何改動']);

    expect($fish->fresh()->name)->toBe('Bb');
    expect(namesOf($fish))->toBe([['yayo', 'Old']]);
    expect(FishNameBackup::where('fish_id', $fish->id)->pluck('id')->all())->toBe($backupsBefore);
});

it('keeps names that differ only by case apart when classifying and unclassifying', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'bb']);
    $this->actingAs(legacyEditor());

    // 勾選同部落：不能把已有的小寫 bb 當成 Bb 而略過新增
    $this->post("/fish/{$fish->id}/tribe-names/classify", ['name' => 'Bb', 'tribes' => ['yayo']])->assertSessionHasNoErrors();
    expect(namesOf($fish))->toBe([['yayo', 'Bb'], ['yayo', 'bb']]);

    // 取消勾選：只能刪掉 Bb，小寫 bb 要留著
    $this->post("/fish/{$fish->id}/tribe-names/classify", ['name' => 'Bb', 'tribes' => []])->assertSessionHasNoErrors();
    expect(namesOf($fish))->toBe([['yayo', 'bb']]);
});

// ==================== AC 19：從魚名移除 ====================

it('removes a classified legacy name from fish.name after backing up, and keeps the tribe names', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb、Cc']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    $this->actingAs(legacyEditor());

    $this->post("/fish/{$fish->id}/tribe-names/remove-legacy", ['name' => 'Bb'])->assertSessionHasNoErrors();

    expect($fish->fresh()->name)->toBe('Aa、Cc');
    expect(namesOf($fish))->toBe([['yayo', 'Bb']]);
    $backup = FishNameBackup::where('fish_id', $fish->id)->orderByDesc('id')->first();
    expect($backup->fish_name)->toBe('Aa、Bb、Cc');
    $this->get("/fish/{$fish->id}")->assertInertia(fn (Assert $page) => $page
        ->where('fish.names', fn ($names) => collect($names)->pluck('name')->all() === ['Aa', 'Cc', 'Bb']));
});

it('refuses to remove a legacy name that is not classified into any tribe yet', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    // 只有大小寫不同的部落名稱不算「已歸類」
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'bb']);
    $this->actingAs(legacyEditor());

    $this->post("/fish/{$fish->id}/tribe-names/remove-legacy", ['name' => 'Bb'])->assertSessionHasErrors('name');

    expect($fish->fresh()->name)->toBe('Aa、Bb');
    expect(FishNameBackup::where('fish_id', $fish->id)->count())->toBe(0);
});

it('never removes the main name, or a name that is not in fish.name any more', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Aa']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Zz']);
    $this->actingAs(legacyEditor());

    $this->post("/fish/{$fish->id}/tribe-names/remove-legacy", ['name' => 'Aa'])->assertSessionHasErrors('name');
    $this->post("/fish/{$fish->id}/tribe-names/remove-legacy", ['name' => 'Zz'])->assertSessionHasErrors('name');

    expect($fish->fresh()->name)->toBe('Aa、Bb');
});

it('rejects removing the same name twice (stale form)', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    $this->actingAs(legacyEditor());

    $this->post("/fish/{$fish->id}/tribe-names/remove-legacy", ['name' => 'Bb'])->assertSessionHasNoErrors();
    $this->post("/fish/{$fish->id}/tribe-names/remove-legacy", ['name' => 'Bb'])->assertSessionHasErrors('name');

    expect($fish->fresh()->name)->toBe('Aa');
});

it('forbids viewer and guest on remove-legacy', function (string $role) {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    $this->actingAs($role === 'viewer' ? User::factory()->lineViewer()->create() : User::factory()->lineGuest()->create());

    $this->post("/fish/{$fish->id}/tribe-names/remove-legacy", ['name' => 'Bb'])->assertForbidden();

    expect($fish->fresh()->name)->toBe('Aa、Bb');
})->with(['viewer', 'guest']);

it('can restore a removal from the backup', function () {
    $fish = Fish::factory()->create(['name' => 'Aa、Bb']);
    FishTribeName::create(['fish_id' => $fish->id, 'tribe' => 'yayo', 'name' => 'Bb']);
    $this->actingAs(legacyEditor());
    $this->post("/fish/{$fish->id}/tribe-names/remove-legacy", ['name' => 'Bb']);
    $backup = FishNameBackup::where('fish_id', $fish->id)->orderByDesc('id')->first();

    $this->post("/fish/{$fish->id}/tribe-names/backups/{$backup->id}/restore", ['preview_token' => previewTokenOf($this, $fish, $backup)])->assertSessionHasNoErrors();

    expect($fish->fresh()->name)->toBe('Aa、Bb');
});
