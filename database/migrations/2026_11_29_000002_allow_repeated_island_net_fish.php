<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * #247 網袋同一條魚可以放好幾格：拿掉「角色＋魚唯一」，改成一般索引；
 * 上線時網袋裡還不在圖鑑的魚補進圖鑑（收集時間＝網袋裡最早的放進時間）。
 * 每一步先看做過沒，中途斷掉重跑會從沒做完的那一步接著做。
 */
return new class extends Migration
{
    private const TABLE = 'island_net_fish';

    private const UNIQUE = 'island_net_fish_island_character_id_fish_id_unique';

    // 外鍵 island_character_id 原本靠唯一索引；先加這個再拿掉唯一，MySQL 才不會擋
    private const INDEX = 'island_net_fish_character_fish_index';

    public function up(): void
    {
        if (! Schema::hasIndex(self::TABLE, self::INDEX)) {
            Schema::table(self::TABLE, fn (Blueprint $table) => $table->index(['island_character_id', 'fish_id'], self::INDEX));
        }

        // 圖鑑已有的略過（角色＋魚唯一），重跑不會多補
        $now = now();
        DB::table('island_collected_fish')->insertOrIgnoreUsing(
            ['island_character_id', 'fish_id', 'collected_at', 'created_at', 'updated_at'],
            DB::table(self::TABLE)
                ->select('island_character_id', 'fish_id')
                ->selectRaw('MIN(netted_at)')
                ->selectRaw('?', [$now])
                ->selectRaw('?', [$now])
                ->groupBy('island_character_id', 'fish_id')
        );

        if (Schema::hasIndex(self::TABLE, self::UNIQUE)) {
            Schema::table(self::TABLE, fn (Blueprint $table) => $table->dropUnique(self::UNIQUE));
        }
    }

    /**
     * 加回唯一前先檢查：同一條魚有多格時什麼都不改、直接失敗。
     * 補進圖鑑的資料不收回（分不出哪些是補的，留著不影響舊版）。
     */
    public function down(): void
    {
        $repeated = DB::table(self::TABLE)
            ->select('island_character_id', 'fish_id')
            ->groupBy('island_character_id', 'fish_id')
            ->havingRaw('COUNT(*) > 1')
            ->exists();
        if ($repeated) {
            throw new RuntimeException('網袋有同一條魚多格，無法加回唯一：先把多的格刪掉（每組只留最早一格）再回復');
        }

        if (! Schema::hasIndex(self::TABLE, self::UNIQUE)) {
            Schema::table(self::TABLE, fn (Blueprint $table) => $table->unique(['island_character_id', 'fish_id'], self::UNIQUE));
        }
        if (Schema::hasIndex(self::TABLE, self::INDEX)) {
            Schema::table(self::TABLE, fn (Blueprint $table) => $table->dropIndex(self::INDEX));
        }
    }
};
