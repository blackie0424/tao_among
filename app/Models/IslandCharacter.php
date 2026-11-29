<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/**
 * 魚島角色：玩家在魚島上給別人看的名字與自己的部落，一個帳號一個。
 * 與帳號名稱（users.name）分開；among 的頁面不使用。
 */
class IslandCharacter extends Model
{
    public const NAME_MAX_LENGTH = 20;

    /** #243 網袋最多放幾條魚 */
    public const NET_CAPACITY = 3;

    /** 沒登入的人設角色時建立的訪客帳號，users.source 的值；分辨訪客一律看這個 */
    public const GUEST_SOURCE = 'island_guest';

    private const GUEST_ROLE = 'guest';

    protected $fillable = ['user_id', 'name', 'tribe'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** #232 圖鑑：在海邊收集過的魚 */
    public function collectedFish(): HasMany
    {
        return $this->hasMany(IslandCollectedFish::class);
    }

    /**
     * #232 把海邊看過的魚收進圖鑑（#247 起不必先寫過）；已經收過的不變（收集時間維持第一次）。
     */
    public function collect(Fish $fish): void
    {
        $this->collectAt($fish->id, now());
    }

    /** #243 網袋：釣起、帶回去問家人的魚，一筆一格 */
    public function netFish(): HasMany
    {
        return $this->hasMany(IslandNetFish::class);
    }

    /**
     * #243 放進網袋：滿了（未軟刪除的魚已有 NET_CAPACITY 格）回傳 false。
     * #247 同一條魚也是新的一格；還不在圖鑑的同一次寫入一起收進圖鑑（收集時間＝放進時間）。
     */
    public function putInNet(Fish $fish): bool
    {
        // 鎖住角色那一列再數：兩個分頁同時放進時，後到的要等先到的提交後才數，不會超過容量
        return DB::transaction(function () use ($fish) {
            self::whereKey($this->id)->lockForUpdate()->first();
            if ($this->netFish()->whereHas('fish')->count() >= self::NET_CAPACITY) {
                return false;
            }
            $now = now();
            IslandNetFish::create(['island_character_id' => $this->id, 'fish_id' => $fish->id, 'netted_at' => $now]);
            $this->collectAt($fish->id, $now);

            return true;
        });
    }

    /**
     * #247 從網袋拿出這條魚一格（放回海裡、問家人）：最早放進的那一格，同時間依網袋紀錄編號；
     * 不在網袋時不做事。鎖住角色那一列再挑，兩個請求同時拿同一條時各拿一格。
     */
    public function takeFromNet(int $fishId): void
    {
        DB::transaction(function () use ($fishId) {
            self::whereKey($this->id)->lockForUpdate()->first();
            $this->netFish()
                ->where('fish_id', $fishId)
                ->orderBy('netted_at')
                ->orderBy('id')
                ->first()
                ?->delete();
        });
    }

    /** 收進圖鑑；已經收過的略過（角色＋魚唯一），收集時間維持第一次 */
    private function collectAt(int $fishId, \DateTimeInterface $at): void
    {
        IslandCollectedFish::insertOrIgnore([[
            'island_character_id' => $this->id,
            'fish_id' => $fishId,
            'collected_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]]);
    }

    /**
     * #243 網袋清單：魚編號，依放進的時間（同時間依網袋紀錄編號）排，軟刪除的魚不列。
     *
     * @return list<int>
     */
    public function net(): array
    {
        return $this->netFish()
            ->whereHas('fish')
            ->orderBy('netted_at')
            ->orderBy('id')
            ->pluck('fish_id')
            ->all();
    }

    /**
     * #232 圖鑑：依收集時間（同時間依收集紀錄編號）排，軟刪除的魚不列、編號依序從 1 補齊；
     * my＝自己部落這條魚的記錄（沒記的題目為 null）。
     *
     * @return list<array{fish_id: int, number: int, my: array{name: ?string, food_category: ?string, processing_method: ?string}}>
     */
    public function collection(): array
    {
        $fishIds = $this->collectedFish()
            ->whereHas('fish')
            ->orderBy('collected_at')
            ->orderBy('id')
            ->pluck('fish_id');
        $records = FishTribeResponse::where(['user_id' => $this->user_id, 'tribe' => $this->tribe])
            ->whereIn('fish_id', $fishIds)
            ->get()
            ->keyBy('fish_id');

        return $fishIds->values()->map(fn (int $fishId, int $index) => [
            'fish_id' => $fishId,
            'number' => $index + 1,
            'my' => array_map(
                fn (string $question) => $records->get($fishId)?->{$question},
                array_combine(FishTribeResponse::ISLAND_QUESTIONS, FishTribeResponse::ISLAND_QUESTIONS)
            ),
        ])->all();
    }

    public static function of(?User $user): ?self
    {
        return $user === null ? null : self::where('user_id', $user->id)->first();
    }

    /** 替既有帳號建立角色；已有角色時回傳原本的，不修改。 */
    public static function createFor(User $user, string $name, string $tribe): self
    {
        self::insertOrIgnore([[
            'user_id' => $user->id,
            'name' => $name,
            'tribe' => $tribe,
            'created_at' => now(),
            'updated_at' => now(),
        ]]);

        return self::where('user_id', $user->id)->firstOrFail();
    }

    /**
     * 建立魚島訪客帳號（沒有 email 與密碼）與它的角色，兩者同一個交易。
     * role 不在 User 的 fillable，另外指定。
     */
    public static function createGuest(string $name, string $tribe): User
    {
        return DB::transaction(function () use ($name, $tribe) {
            $user = new User(['name' => $name, 'source' => self::GUEST_SOURCE]);
            $user->role = self::GUEST_ROLE;
            $user->save();
            self::createFor($user, $name, $tribe);

            return $user;
        });
    }
}
