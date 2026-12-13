<?php

namespace App\Services;

use App\Models\Fish;
use App\Models\FishAudio;
use App\Models\FishNameBackup;
use App\Models\FishTribeName;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * 部落對應名稱的寫入。每個方法都先鎖魚、鎖後重新讀取再驗證（與 FishAudioRecordingService 同一個鎖順序）。
 * 判重只比對完整字串（前後空白去掉、大小寫不同視為不同名稱），不靠資料庫的字串比對。
 */
class FishTribeNameService
{
    public const NAME_MAX_LENGTH = 255;

    public const UNKNOWN_NAME = '我不知道';

    public const DUPLICATE_MESSAGE = '這個名稱已存在';

    public const GONE_MESSAGE = '這個名稱已被改掉或刪掉，請重新整理';

    public function __construct(private readonly FishNameSplitter $splitter) {}

    /** 「用主要名稱」是否可用：fish.name 為空、「我不知道」、或含「、」（舊資料還沒搬完）時不可用 */
    public function canUseMainName(Fish $fish): bool
    {
        return $this->mainNameOrNull($fish) !== null;
    }

    public function add(int $fishId, string $tribe, string $name): FishTribeName
    {
        $this->assertTribe($tribe);
        $name = $this->normalize($name);

        return DB::transaction(function () use ($fishId, $tribe, $name) {
            $fish = Fish::lockForUpdate()->findOrFail($fishId);
            $this->assertNotDuplicate($fishId, $tribe, $name, null);
            $this->backup($fish);

            return FishTribeName::create(['fish_id' => $fishId, 'tribe' => $tribe, 'name' => $name]);
        });
    }

    public function useMainName(int $fishId, string $tribe): FishTribeName
    {
        $this->assertTribe($tribe);

        return DB::transaction(function () use ($fishId, $tribe) {
            $fish = Fish::lockForUpdate()->findOrFail($fishId);
            $main = $this->mainNameOrNull($fish);
            if ($main === null) {
                throw ValidationException::withMessages(['name' => '這條魚目前沒有可複製的主要名稱']);
            }
            $this->assertNotDuplicate($fishId, $tribe, $main, null);
            $this->backup($fish);

            return FishTribeName::create(['fish_id' => $fishId, 'tribe' => $tribe, 'name' => $main]);
        });
    }

    public function rename(int $fishId, int $nameId, string $currentName, string $newName): FishTribeName
    {
        $newName = $this->normalize($newName);

        return DB::transaction(function () use ($fishId, $nameId, $currentName, $newName) {
            $fish = Fish::lockForUpdate()->findOrFail($fishId);
            $row = $this->lockedRow($fishId, $nameId, $currentName);
            if ($row->name === $newName) {
                return $row; // 文字沒有改（含去空白後相同）：不備份、不動錄音
            }
            $this->assertNotDuplicate($fishId, $row->tribe, $newName, $row->id);
            $this->backup($fish);
            $this->renameRecordings($fishId, $row->tribe, $currentName, $newName);
            $row->update(['name' => $newName]);

            return $row;
        });
    }

    public function delete(int $fishId, int $nameId, string $currentName): void
    {
        DB::transaction(function () use ($fishId, $nameId, $currentName) {
            $fish = Fish::lockForUpdate()->findOrFail($fishId);
            $row = $this->lockedRow($fishId, $nameId, $currentName);
            $this->backup($fish);
            $row->delete();
        });
    }

    /**
     * 顯示用的名稱清單（魚頁、清單共用）：主要名稱（fish.name 拆出的第一個）在前，接著 fish.name 其餘的舊名稱，
     * 再來是部落名稱；相同文字只列一次（大小寫不同視為不同名稱）。每個名稱附所屬的部落（沒有就是空陣列），
     * 部落依設定的部落順序。沒有部落名稱的魚就是 fish.name 拆出的名稱。
     *
     * @return list<array{name: string, name_tribes: list<string>}>
     */
    public function displayNames(Fish $fish): array
    {
        $rows = $fish->relationLoaded('tribeNames') ? $fish->tribeNames : $fish->tribeNames()->orderBy('id')->get();
        $order = array_flip(config('fish_options.tribes', []));
        $rows = $rows->sortBy(fn ($row) => $order[$row->tribe] ?? PHP_INT_MAX)->values();

        $names = $this->splitter->split((string) $fish->name);
        foreach ($rows as $row) {
            $names[] = $row->name;
        }

        return array_map(fn (string $name) => [
            'name' => $name,
            'name_tribes' => $rows->filter(fn ($row) => $row->name === $name)->pluck('tribe')->unique()->values()->all(),
        ], array_values(array_unique($names)));
    }

    /** 舊名稱：fish.name 以「、」拆出的名稱，第一個是主要名稱，其餘為舊名稱；各自附已歸到哪些部落 */
    public function legacyNames(Fish $fish): array
    {
        $legacy = array_slice($this->splitter->split((string) $fish->name), 1);
        $rows = FishTribeName::where('fish_id', $fish->id)->orderBy('tribe')->get(['tribe', 'name']);

        return array_map(fn (string $name) => [
            'name' => $name,
            'tribes' => $rows->filter(fn ($r) => $r->name === $name)->pluck('tribe')->values()->all(),
        ], $legacy);
    }

    /**
     * 歸類：把一個舊名稱設成「屬於這些部落」。補上沒有的、取消沒勾的（只動這個名稱的部落名稱），不改 fish.name、不動錄音。
     *
     * @param  list<string>  $tribes
     */
    public function classify(int $fishId, string $name, array $tribes): void
    {
        foreach ($tribes as $tribe) {
            $this->assertTribe($tribe);
        }

        DB::transaction(function () use ($fishId, $name, $tribes) {
            $fish = Fish::lockForUpdate()->findOrFail($fishId);
            if (! in_array($name, array_slice($this->splitter->split((string) $fish->name), 1), true)) {
                throw ValidationException::withMessages(['name' => self::GONE_MESSAGE]);
            }
            // 大小寫不同視為不同名稱：取出這條魚的部落名稱後在 PHP 以完整字串比對（MySQL 的字串比對可能不分大小寫）
            $existing = FishTribeName::where('fish_id', $fishId)->lockForUpdate()->get()->filter(fn ($r) => $r->name === $name)->values();
            $this->backup($fish);

            foreach ($existing->filter(fn ($r) => ! in_array($r->tribe, $tribes, true)) as $row) {
                $row->delete();
            }
            foreach (array_diff(array_unique($tribes), $existing->pluck('tribe')->all()) as $tribe) {
                FishTribeName::create(['fish_id' => $fishId, 'tribe' => $tribe, 'name' => $name]);
            }
        });
    }

    /**
     * 從魚名移除：把一個舊名稱從 fish.name 拿掉（部落名稱不動，魚頁與清單仍會列出它）。
     * 主要名稱（第一個）不能移除；舊名稱要至少歸到一個部落（完整字串相同的部落名稱）才可以。先鎖魚並備份。
     */
    public function removeLegacyName(int $fishId, string $name): void
    {
        DB::transaction(function () use ($fishId, $name) {
            $fish = Fish::lockForUpdate()->findOrFail($fishId);
            $names = $this->splitter->split((string) $fish->name);
            if (! in_array($name, array_slice($names, 1), true)) {
                throw ValidationException::withMessages(['name' => $names !== [] && $names[0] === $name ? '主要名稱不能從魚名移除' : self::GONE_MESSAGE]);
            }
            $classified = FishTribeName::where('fish_id', $fishId)->get(['name'])->contains(fn ($row) => $row->name === $name);
            if (! $classified) {
                throw ValidationException::withMessages(['name' => '這個名稱還沒有歸到任何部落，不能從魚名移除']);
            }
            $this->backup($fish);
            $fish->update(['name' => implode(FishNameSplitter::SEPARATOR, array_values(array_filter($names, fn ($n) => $n !== $name)))]);
        });
    }

    /** 改主要名稱（fish.name）：先鎖魚並備份；目前不含「、」的魚不能存入含「、」的值 */
    public function updateMainName(int $fishId, string $name): Fish
    {
        return DB::transaction(function () use ($fishId, $name) {
            $fish = Fish::lockForUpdate()->findOrFail($fishId);
            $sep = FishNameSplitter::SEPARATOR;
            if (str_contains($name, $sep) && ! str_contains((string) $fish->name, $sep)) {
                throw ValidationException::withMessages(['name' => '主要名稱只能放一個名稱，不可含「、」']);
            }
            $this->backup($fish);
            $fish->update(['name' => $name]);

            return $fish;
        });
    }

    /** 還原預覽：還原到這份備份時，魚名怎麼變、哪些部落名稱會新增或移除 */
    public function restorePreview(int $fishId, int $backupId): array
    {
        $fish = Fish::findOrFail($fishId);
        $backup = $this->backupOf($fishId, $backupId);

        return $this->previewOf($fish, $backup, $this->currentRows($fishId));
    }

    /** 還原：一個交易內把 fish.name 與部落名稱換成備份的內容（不動錄音）；還原前先備份目前狀態，之後還能退回 */
    public function restore(int $fishId, int $backupId, string $previewToken): void
    {
        try {
            $this->restoreInTransaction($fishId, $backupId, $previewToken);
        } catch (QueryException) {
            throw ValidationException::withMessages(['backup' => '還原失敗，資料沒有任何改動']);
        }
    }

    private function restoreInTransaction(int $fishId, int $backupId, string $previewToken): void
    {
        DB::transaction(function () use ($fishId, $backupId, $previewToken) {
            $fish = Fish::lockForUpdate()->findOrFail($fishId);
            $backup = $this->backupOf($fishId, $backupId);
            $snapshot = $backup->tribe_names;
            foreach ($snapshot as $item) {
                $this->assertTribe((string) ($item['tribe'] ?? ''));
            }
            $current = FishTribeName::where('fish_id', $fishId)->lockForUpdate()->get();
            // 鎖後重算差異：和使用者確認時看到的預覽不同（有人在預覽後改了資料），就要求重新預覽
            if (! hash_equals($this->previewOf($fish, $backup, $this->currentRows($fishId))['token'], $previewToken)) {
                throw ValidationException::withMessages(['backup' => '資料在你預覽後有變動，請重新預覽再確認']);
            }
            $this->backup($fish);

            $keep = [];
            foreach ($snapshot as $item) {
                $match = $current->first(fn ($r) => $r->tribe === $item['tribe'] && $r->name === $item['name'] && ! in_array($r->id, $keep, true));
                if ($match) {
                    $keep[] = $match->id;
                } else {
                    $keep[] = FishTribeName::create(['fish_id' => $fishId, 'tribe' => $item['tribe'], 'name' => $item['name']])->id;
                }
            }
            FishTribeName::where('fish_id', $fishId)->whereNotIn('id', $keep)->delete();
            $fish->update(['name' => $backup->fish_name]);
        });
    }

    /** 備份：必須在已鎖魚的交易內呼叫。每條魚只留最近 FishNameBackup::KEEP 份 */
    private function backup(Fish $fish): void
    {
        FishNameBackup::create([
            'fish_id' => $fish->id,
            'fish_name' => $fish->name,
            'tribe_names' => FishTribeName::where('fish_id', $fish->id)->orderBy('id')->get(['tribe', 'name'])->map->only(['tribe', 'name'])->all(),
            'created_by' => Auth::id(),
            'created_at' => now(),
        ]);
        $stale = FishNameBackup::where('fish_id', $fish->id)->orderByDesc('id')->pluck('id')->slice(FishNameBackup::KEEP);
        if ($stale->isNotEmpty()) {
            FishNameBackup::whereIn('id', $stale)->delete();
        }
    }

    private function backupOf(int $fishId, int $backupId): FishNameBackup
    {
        $backup = FishNameBackup::where('fish_id', $fishId)->find($backupId);
        if (! $backup) {
            throw ValidationException::withMessages(['backup' => '找不到這份備份（可能已被新的備份擠掉）']);
        }

        return $backup;
    }

    /** 目前的部落名稱（依編號排序，預覽與還原算出同一份差異） */
    private function currentRows(int $fishId): array
    {
        return FishTribeName::where('fish_id', $fishId)->orderBy('id')->get(['tribe', 'name'])->map->only(['tribe', 'name'])->all();
    }

    /** 差異加上 token：token 綁定備份與差異內容，還原時用來確認使用者看到的就是現在要覆寫的 */
    private function previewOf(Fish $fish, FishNameBackup $backup, array $current): array
    {
        $diff = $this->diff($fish, $backup, $current);

        return $diff + ['token' => hash('sha256', json_encode([$backup->id, $diff]))];
    }

    private function diff(Fish $fish, FishNameBackup $backup, array $current): array
    {
        $key = fn (array $r) => $r['tribe']."\0".$r['name'];
        $snapshot = array_map(fn ($r) => ['tribe' => $r['tribe'], 'name' => $r['name']], $backup->tribe_names);
        $currentKeys = array_map($key, $current);
        $snapshotKeys = array_map($key, $snapshot);

        return [
            'fish_name' => $fish->name === $backup->fish_name ? null : ['from' => $fish->name, 'to' => $backup->fish_name],
            'add' => array_values(array_filter($snapshot, fn ($r) => ! in_array($key($r), $currentKeys, true))),
            'remove' => array_values(array_filter($current, fn ($r) => ! in_array($key($r), $snapshotKeys, true))),
        ];
    }

    /**
     * 部落名稱改字：使用它的錄音（同部落、同名稱）在同一個交易內跟著改名並保留主要發音標記；
     * 新名稱那一組已有別段主要發音時，被改名的這幾段標記清除（一組最多一段）。
     */
    private function renameRecordings(int $fishId, string $tribe, string $oldName, string $newName): void
    {
        $audios = FishAudio::where('fish_id', $fishId)->lockForUpdate()->get();
        $moving = $audios->filter(fn (FishAudio $a) => $a->locate === $tribe && $a->spoken_name === $oldName);
        if ($moving->isEmpty()) {
            return;
        }
        $targetHasPrimary = $audios->contains(fn (FishAudio $a) => $a->locate === $tribe && $a->spoken_name === $newName && $a->is_primary);
        foreach ($moving as $audio) {
            $audio->update(['spoken_name' => $newName, 'is_primary' => $targetHasPrimary ? false : $audio->is_primary]);
        }
    }

    private function mainNameOrNull(Fish $fish): ?string
    {
        $raw = (string) $fish->name;
        if (str_contains($raw, FishNameSplitter::SEPARATOR)) {
            return null;
        }
        $parts = $this->splitter->split($raw);

        return ($parts === [] || $parts[0] === self::UNKNOWN_NAME) ? null : $parts[0];
    }

    private function lockedRow(int $fishId, int $nameId, string $currentName): FishTribeName
    {
        $row = FishTribeName::lockForUpdate()->where('fish_id', $fishId)->find($nameId);
        if (! $row || $row->name !== $currentName) {
            throw ValidationException::withMessages(['name' => self::GONE_MESSAGE]);
        }

        return $row;
    }

    private function assertNotDuplicate(int $fishId, string $tribe, string $name, ?int $exceptId): void
    {
        $exists = FishTribeName::where('fish_id', $fishId)->where('tribe', $tribe)
            ->when($exceptId, fn ($q) => $q->where('id', '!=', $exceptId))
            ->pluck('name')
            ->contains(fn (string $existing) => $existing === $name);
        if ($exists) {
            throw ValidationException::withMessages(['name' => self::DUPLICATE_MESSAGE]);
        }
    }

    private function assertTribe(string $tribe): void
    {
        if (! in_array($tribe, config('fish_options.tribes'), true)) {
            throw ValidationException::withMessages(['tribe' => '部落不正確']);
        }
    }

    /** 去頭尾空白（與 FishNameSplitter 同一組字元）；空、超過長度上限拒絕。不拆「、」：一筆就是使用者輸入的完整文字 */
    private function normalize(string $name): string
    {
        $clean = $this->splitter->trimEdges($name);
        if ($clean === '') {
            throw ValidationException::withMessages(['name' => '名稱不可為空']);
        }
        if (mb_strlen($clean) > self::NAME_MAX_LENGTH) {
            throw ValidationException::withMessages(['name' => '名稱最多 '.self::NAME_MAX_LENGTH.' 字']);
        }

        return $clean;
    }
}
