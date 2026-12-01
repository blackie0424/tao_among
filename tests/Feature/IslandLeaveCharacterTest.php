<?php

use App\Models\Fish;
use App\Models\IslandCharacter;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

function leaveGuest(string $name = '阿海'): array
{
    $user = IslandCharacter::createGuest($name, 'yayo');

    return [$user, IslandCharacter::of($user)];
}

function islandRowCounts(): array
{
    return collect(['users', 'island_characters', 'fish_tribe_responses', 'island_collected_fish', 'island_net_fish'])
        ->mapWithKeys(fn (string $table) => [$table => DB::table($table)->count()])
        ->all();
}

// AC 3
it('訪客帶著目前角色的編號離開：登出、導到建角色頁，資料筆數不變', function () {
    [$user, $character] = leaveGuest();
    $fish = Fish::factory()->create();
    $character->collect($fish);
    $character->putInNet($fish);
    $before = islandRowCounts();
    expect($before)->toMatchArray(['users' => 1, 'island_characters' => 1, 'island_collected_fish' => 1, 'island_net_fish' => 1]);

    $this->actingAs($user)
        ->post('/island/character/leave', ['character_id' => $character->id])
        ->assertRedirect('/island/character');

    $this->assertGuest();
    expect(islandRowCounts())->toBe($before);
    $this->get('/island')->assertRedirect('/island/character');
});

it('換角導到建角色頁時 just_left 為 true，只有那一次', function () {
    [$user, $character] = leaveGuest();

    $this->actingAs($user)->post('/island/character/leave', ['character_id' => $character->id]);

    $this->get('/island/character')->assertInertia(fn ($page) => $page->where('just_left', true));
    $this->get('/island/character')->assertInertia(fn ($page) => $page->where('just_left', false));
});

it('第一次進建角色頁 just_left 為 false', function () {
    $this->get('/island/character')->assertInertia(fn ($page) => $page->where('just_left', false));
});

it('角色編號對不上（另一分頁已換角）：不登出、不改資料，導回 /island 並提示', function () {
    [$user, $character] = leaveGuest();
    $before = islandRowCounts();

    $this->actingAs($user)
        ->post('/island/character/leave', ['character_id' => $character->id + 100])
        ->assertRedirect('/island')
        ->assertSessionHas('info', '角色已經換過了');

    $this->assertAuthenticatedAs($user);
    expect(islandRowCounts())->toBe($before);
});

it('重複送出同一個請求：第二次導到建角色頁，不登出之後新建的角色', function () {
    [$user, $character] = leaveGuest('舊的');
    $this->actingAs($user)->post('/island/character/leave', ['character_id' => $character->id])
        ->assertRedirect('/island/character');

    $this->post('/island/character/leave', ['character_id' => $character->id])
        ->assertRedirect('/island/character');

    [$newUser, $newCharacter] = leaveGuest('新的');
    $this->actingAs($newUser)
        ->post('/island/character/leave', ['character_id' => $character->id])
        ->assertRedirect('/island');
    $this->assertAuthenticatedAs($newUser);
    expect(IslandCharacter::of($newUser)->id)->toBe($newCharacter->id);
});

// AC 4
it('非訪客帳號（among 登入、有魚島角色）打 leave 不登出、不改資料', function () {
    $user = User::factory()->create(['role' => 'viewer']);
    $character = IslandCharacter::create(['user_id' => $user->id, 'name' => '阿海', 'tribe' => 'yayo']);
    $before = islandRowCounts();

    $this->actingAs($user)
        ->post('/island/character/leave', ['character_id' => $character->id])
        ->assertRedirect('/island');

    $this->assertAuthenticatedAs($user);
    expect(islandRowCounts())->toBe($before);
});

it('沒登入、或登入但沒有魚島角色：導到建角色頁，不改資料', function () {
    $this->post('/island/character/leave', ['character_id' => 1])->assertRedirect('/island/character');

    $user = User::factory()->create(['role' => 'viewer']);
    $this->actingAs($user)->post('/island/character/leave', ['character_id' => 1])
        ->assertRedirect('/island/character');
    $this->assertAuthenticatedAs($user);
});

it('character_id 缺漏或不是數字：不登出', function (mixed $payload) {
    [$user] = leaveGuest();

    $this->actingAs($user)->post('/island/character/leave', $payload)->assertSessionHasErrors('character_id');

    $this->assertAuthenticatedAs($user);
})->with([[[]], [['character_id' => 'abc']], [['character_id' => '']]]);

// AC 1 的頁面資料
it('頁面資料的 character.is_guest：訪客 true、非訪客 false', function () {
    [$guest] = leaveGuest();
    $this->actingAs($guest)->get('/island')->assertInertia(fn ($page) => $page->where('character.is_guest', true));

    $member = User::factory()->create(['role' => 'viewer']);
    IslandCharacter::create(['user_id' => $member->id, 'name' => '阿海', 'tribe' => 'yayo']);
    $this->actingAs($member)->get('/island')->assertInertia(fn ($page) => $page->where('character.is_guest', false));
});

// AC 6 憑證
it('登出後記住登入的 token 換新，舊 token 不能復登入', function () {
    [$user, $character] = leaveGuest();
    $user->setRememberToken('old-remember-token');
    $user->save();

    $this->actingAs($user)->post('/island/character/leave', ['character_id' => $character->id]);

    expect($user->fresh()->getRememberToken())->not->toBe('old-remember-token');
});

it('舊頁後續送出的請求不再以舊角色執行', function () {
    [$user, $character] = leaveGuest();
    $this->actingAs($user)->post('/island/character/leave', ['character_id' => $character->id]);

    $this->post('/island/location', ['tribe' => 'yayo'])->assertRedirect('/island/character');
});

it('換角請求不佔建角色的限流額度', function () {
    foreach (range(1, 10) as $_) {
        $this->post('/island/character/leave', ['character_id' => 1])->assertRedirect('/island/character');
    }

    $this->post('/island/character', ['name' => '阿海', 'tribe' => 'yayo'])->assertRedirect('/island');
});
