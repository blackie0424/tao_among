<?php

namespace App\Services;

use App\Models\Fish;
use App\Models\FishTribeName;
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
            Fish::lockForUpdate()->findOrFail($fishId);
            $this->assertNotDuplicate($fishId, $tribe, $name, null);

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

            return FishTribeName::create(['fish_id' => $fishId, 'tribe' => $tribe, 'name' => $main]);
        });
    }

    public function rename(int $fishId, int $nameId, string $currentName, string $newName): FishTribeName
    {
        $newName = $this->normalize($newName);

        return DB::transaction(function () use ($fishId, $nameId, $currentName, $newName) {
            Fish::lockForUpdate()->findOrFail($fishId);
            $row = $this->lockedRow($fishId, $nameId, $currentName);
            $this->assertNotDuplicate($fishId, $row->tribe, $newName, $row->id);
            $row->update(['name' => $newName]);

            return $row;
        });
    }

    public function delete(int $fishId, int $nameId, string $currentName): void
    {
        DB::transaction(function () use ($fishId, $nameId, $currentName) {
            Fish::lockForUpdate()->findOrFail($fishId);
            $this->lockedRow($fishId, $nameId, $currentName)->delete();
        });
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

    /** 去頭尾空白（與 FishNameSplitter 同一組字元）；空、含「、」、超過長度上限都拒絕 */
    private function normalize(string $name): string
    {
        if (str_contains($name, FishNameSplitter::SEPARATOR)) {
            throw ValidationException::withMessages(['name' => '一筆只能放一個名稱，不可含「、」']);
        }
        $parts = $this->splitter->split($name);
        $clean = $parts[0] ?? '';
        if ($clean === '') {
            throw ValidationException::withMessages(['name' => '名稱不可為空']);
        }
        if (mb_strlen($clean) > self::NAME_MAX_LENGTH) {
            throw ValidationException::withMessages(['name' => '名稱最多 '.self::NAME_MAX_LENGTH.' 字']);
        }

        return $clean;
    }
}
