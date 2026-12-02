<?php

use App\Models\CaptureRecord;
use App\Models\Fish;
use App\Models\FishTribeResponse;
use App\Models\IslandCharacter;
use App\Models\TribalClassification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/** #285 問家人：玩家（部落 iratay）與他圖鑑裡的魚。 */
function familyPlayer(string $tribe = 'iratay'): User
{
    $user = User::factory()->create();
    IslandCharacter::create(['user_id' => $user->id, 'name' => '阿海', 'tribe' => $tribe]);

    return $user;
}

/** 魚放進這個玩家的圖鑑（收進圖鑑的方式同遊戲：IslandCharacter::collect）。 */
function familyFish(User $player, int $id = 1, string $name = '魚A', bool $collected = true): Fish
{
    $fish = Fish::factory()->create(['id' => $id, 'name' => $name]);
    if ($collected) {
        IslandCharacter::of($player)->collect($fish);
    }

    return $fish;
}

function familyField(Fish $fish, string $tribe, string $category, string $method, ?string $notes = null): TribalClassification
{
    return TribalClassification::create(['fish_id' => $fish->id, 'tribe' => $tribe, 'food_category' => $category, 'processing_method' => $method, 'notes' => $notes]);
}

/** $people＝[分類, 處理方式] 的清單，每一項由不同的人回答。 */
function familyPlayersSay(Fish $fish, string $tribe, array $people): void
{
    foreach ($people as [$category, $method]) {
        FishTribeResponse::create(['user_id' => User::factory()->create()->id, 'fish_id' => $fish->id, 'tribe' => $tribe, 'food_category' => $category, 'processing_method' => $method]);
    }
}

function askFamily($test, int $fishId, string $tribe = 'iratay')
{
    return $test->getJson("/island/tribes/{$tribe}/fish/{$fishId}/family");
}

// AC 1：田調層
it('有田調：講田調（不管玩家怎麼說），右欄是田調值、來源是田調', function () {
    $player = familyPlayer();
    $fish = familyFish($player);
    familyField($fish, 'iratay', 'oyod', '去魚鱗');
    $this->actingAs($player);

    askFamily($this, 1)->assertOk()->assertExactJson([
        'line' => '這是 魚A。我們 iratay 的記錄，它是 oyod；處理方式的記錄是 去魚鱗。',
        'rows' => [
            ['question' => 'food_category', 'values' => ['oyod'], 'source' => 'field'],
            ['question' => 'processing_method', 'values' => ['去魚鱗'], 'source' => 'field'],
        ],
    ]);
});

it('田調的處理方式是「不食用」：家人說不吃，右欄仍是田調原值', function () {
    $player = familyPlayer();
    familyField(familyFish($player), 'iratay', 'oyod', '不食用');
    $this->actingAs($player);

    $json = askFamily($this, 1)->assertOk()->json();

    expect($json['line'])->toBe('這是 魚A。我們 iratay 的記錄，它是 oyod；處理方式的記錄是 不吃。')
        ->and($json['rows'][1])->toBe(['question' => 'processing_method', 'values' => ['不食用'], 'source' => 'field']);
});

// AC 2：玩家多數層
it('沒有田調：講玩家多數，用不確定的口氣、來源是玩家；處理方式的「我不知道」不算', function () {
    $player = familyPlayer();
    $fish = familyFish($player);
    familyPlayersSay($fish, 'iratay', [['oyod', '剝皮'], ['oyod', '剝皮'], ['rahet', '我不知道'], ['rahet', '我不知道'], [null, '我不知道']]);
    $this->actingAs($player);

    askFamily($this, 1)->assertOk()->assertExactJson([
        'line' => '這是 魚A。我好像聽人說它是 oyod 或 rahet；處理方式好像聽說是 剝皮。',
        'rows' => [
            ['question' => 'food_category', 'values' => ['oyod', 'rahet'], 'source' => 'players'],
            ['question' => 'processing_method', 'values' => ['剝皮'], 'source' => 'players'],
        ],
    ]);
});

it('兩題各自判斷：分類有田調、處理方式沒有田調就講玩家多數', function () {
    $player = familyPlayer();
    $fish = familyFish($player);
    familyField($fish, 'iratay', 'oyod', '?');
    familyPlayersSay($fish, 'iratay', [['oyod', '剝皮']]);
    $this->actingAs($player);

    $json = askFamily($this, 1)->assertOk()->json();

    expect($json['line'])->toBe('這是 魚A。我們 iratay 的記錄，它是 oyod；處理方式好像聽說是 剝皮。')
        ->and(array_column($json['rows'], 'source'))->toBe(['field', 'players']);
});

// AC 3：回家問老人家
it('都沒有：請回家問老人家；別的部落有田調或玩家說法也不提，右欄沒有值', function () {
    $player = familyPlayer();
    $fish = familyFish($player, 1, FishTribeResponse::UNNAMED_FISH_NAME);
    familyField($fish, 'yayo', 'oyod', '去魚鱗');
    familyPlayersSay($fish, 'yayo', [['oyod', '剝皮']]);
    $this->actingAs($player);

    $json = askFamily($this, 1)->assertOk()->json();

    expect($json['line'])->toBe('這是 這條還沒有名字的魚。這條魚我不太清楚，你回家問問老人家，再回來告訴我。')
        ->and($json['line'])->not->toContain('yayo')
        ->and($json['rows'])->toBe([
            ['question' => 'food_category', 'values' => [], 'source' => 'none'],
            ['question' => 'processing_method', 'values' => [], 'source' => 'none'],
        ]);
});

it('只有一題沒有：那一題請回家問老人家，另一題照講', function () {
    $player = familyPlayer();
    familyField(familyFish($player), 'iratay', 'oyod', '?');
    $this->actingAs($player);

    $json = askFamily($this, 1)->assertOk()->json();

    expect($json['line'])->toBe('這是 魚A。我們 iratay 的記錄，它是 oyod；怎麼處理我也不清楚。不清楚的，你回家問問老人家，再回來告訴我。')
        ->and(array_column($json['rows'], 'source'))->toBe(['field', 'none']);
});

it('田調是 ?（沒記錄）或已軟刪除：都當沒有田調', function () {
    $player = familyPlayer();
    $deleted = familyField(familyFish($player), 'iratay', 'oyod', '去魚鱗');
    $deleted->delete();
    familyField(familyFish($player, 2, '魚B'), 'iratay', '?', '?');
    $this->actingAs($player);

    foreach ([1, 2] as $id) {
        expect(array_column(askFamily($this, $id)->assertOk()->json('rows'), 'source'))->toBe(['none', 'none']);
    }
});

// AC 4：也有人說
it('田調與玩家多數不同：講田調再加也有人說（平手全列、與田調相同的不列）；一樣就不加', function () {
    $player = familyPlayer();
    $fish = familyFish($player);
    familyField($fish, 'iratay', 'oyod', '不去魚鱗');
    familyPlayersSay($fish, 'iratay', [['oyod', '不食用'], ['rahet', '不食用'], ['oyod', '不去魚鱗'], ['rahet', '不去魚鱗']]);
    $this->actingAs($player);

    $json = askFamily($this, 1)->assertOk()->json();

    expect($json['line'])->toBe('這是 魚A。我們 iratay 的記錄，它是 oyod；處理方式的記錄是 不去魚鱗。也有人說它是 rahet。也有人說處理方式是 不吃。')
        ->and($json['rows'][0]['values'])->toBe(['oyod']);

    familyPlayersSay($fish, 'iratay', [['oyod', '不去魚鱗']]);
    familyPlayersSay($fish, 'iratay', [['oyod', '不去魚鱗']]);
    expect(askFamily($this, 1)->json('line'))->toBe('這是 魚A。我們 iratay 的記錄，它是 oyod；處理方式的記錄是 不去魚鱗。');
});

// AC 5：資料範圍
it('只回 line 與 rows，田調備註不在回應裡；只讀家人所在部落的田調', function () {
    $player = familyPlayer();
    $fish = familyFish($player);
    familyField($fish, 'iratay', 'oyod', '去魚鱗', '訪談備註不可外流');
    familyField($fish, 'yayo', 'rahet', '剝皮', '別的部落備註');
    $this->actingAs($player);

    $response = askFamily($this, 1, 'iratay')->assertOk();

    expect(array_keys($response->json()))->toBe(['line', 'rows'])
        ->and($response->getContent())->not->toContain('備註')
        ->and($response->json('rows.0.values'))->toBe(['oyod']);
    expect(askFamily($this, 1, 'yayo')->json('rows.0.values'))->toBe(['rahet']);
});

it('魚不在圖鑑、魚不存在、魚軟刪除（即使還在圖鑑）、部落不在清單裡、別人的圖鑑：一律 404', function () {
    $player = familyPlayer();
    familyField(familyFish($player, 1, '魚A', collected: false), 'iratay', 'oyod', '去魚鱗');
    familyField(familyFish($player, 2, '魚B'), 'iratay', 'oyod', '去魚鱗');
    Fish::find(2)->delete();
    $otherPlayer = familyPlayer('yayo');
    familyFish($otherPlayer, 3, '魚C');
    familyField(Fish::find(3), 'iratay', 'oyod', '去魚鱗');
    familyFish($player, 4, '魚D');
    $this->actingAs($player);

    askFamily($this, 1)->assertNotFound();
    askFamily($this, 2)->assertNotFound();
    askFamily($this, 99)->assertNotFound();
    askFamily($this, 3)->assertNotFound();
    askFamily($this, 4, 'nowhere')->assertNotFound();
    askFamily($this, 4)->assertOk();
});

it('沒有魚島角色不能問；用既有 island-response 限流', function () {
    $player = familyPlayer();
    familyFish($player);
    askFamily($this, 1)->assertRedirect();

    $this->actingAs(User::factory()->create());
    askFamily($this, 1)->assertRedirect();

    $this->actingAs($player);
    foreach (range(1, 30) as $ignored) {
        askFamily($this, 1)->assertOk();
    }
    askFamily($this, 1)->assertStatus(429);
});

it('#297 AC 5 釣不到的魚（只有網魚、符合的捕獲紀錄已軟刪除）已在圖鑑：照樣回答', function () {
    $player = familyPlayer('iratay');
    $netOnly = familyFish($player, 1, '網魚');
    CaptureRecord::factory()->create(['fish_id' => 1, 'capture_method' => '網捕']);
    familyField($netOnly, 'iratay', 'oyod', '去魚鱗');
    $recordGone = familyFish($player, 2, '釣過的魚');
    CaptureRecord::factory()->create(['fish_id' => 2, 'capture_method' => 'mamacik'])->delete();
    $this->actingAs($player);

    askFamily($this, 1)->assertOk()->assertJsonPath('line', '這是 網魚。我們 iratay 的記錄，它是 oyod；處理方式的記錄是 去魚鱗。');
    askFamily($this, 2)->assertOk()->assertJsonPath('line', '這是 釣過的魚。這條魚我不太清楚，你回家問問老人家，再回來告訴我。');
});
