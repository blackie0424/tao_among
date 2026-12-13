<?php

namespace App\Services\Line;

use Illuminate\Support\Facades\Cache;

/**
 * LINE「新增發音」流程的暫存狀態（以使用者為 key，5 分鐘過期）。
 *
 * 流程綁定一隻魚：按「新增發音」時建立，之後選拼字、選部落、重新錄製的按鈕所帶的魚編號都必須與它一致，
 * 否則視為過期。多名稱的魚另外暫存「選單產生當下的拼字清單」，選取時要與目前的拆分結果完全一致。
 * 部落、錄音狀態沿用既有的快取鍵（audio_tribe、adding_audio、pending_audio_fish）。
 */
class LineAudioFlowState
{
    /** LINE 快速回覆按鈕數量上限 */
    public const MAX_CHOICES = 13;

    public const MESSAGE_EXPIRED = '❌ 這個按鈕已過期，請重新操作。';

    public const MESSAGE_NAME_CHANGED = '❌ 名稱已變更，請重新操作。';

    private const MODE_TRIBE = 'tribe';

    private const TTL_MINUTES = 5;

    /**
     * 新流程開始（前一次的暫存要先 clear）：綁定這隻魚。
     * 多名稱的魚暫存這次的拼字清單，等使用者選；單一名稱的魚當下就綁定該拼字，之後改名要被擋下。
     */
    public function begin(string $userId, int $fishId, array $names): void
    {
        $this->put($userId, 'audio_fish', $fishId);
        if (count($names) > 1) {
            $this->put($userId, 'audio_choices', array_values($names));
        } else {
            $this->put($userId, 'audio_name', $names[0]);
        }
    }

    /**
     * 魚有部落名稱時的新流程：先選部落，再從該部落的名稱選。只綁定魚並記下「部落名稱模式」，
     * 之後提交時若這條魚已經沒有部落名稱，就知道使用者選的名稱已過期。
     */
    public function beginByTribe(string $userId, int $fishId): void
    {
        $this->put($userId, 'audio_fish', $fishId);
        $this->put($userId, 'audio_mode', self::MODE_TRIBE);
    }

    public function isByTribe(string $userId): bool
    {
        return Cache::get($this->key($userId, 'audio_mode')) === self::MODE_TRIBE;
    }

    /** 部落名稱模式：選好部落後，該部落有多個名稱要使用者選；只有一個名稱就直接帶入。 */
    public function offerChoices(string $userId, array $names): void
    {
        $this->put($userId, 'audio_choices', array_values($names));
    }

    public function bindName(string $userId, string $name): void
    {
        $this->put($userId, 'audio_name', $name);
    }

    /** 這個按鈕所帶的魚編號是否就是目前流程的魚。 */
    public function owns(string $userId, int $fishId): bool
    {
        return (int) Cache::get($this->key($userId, 'audio_fish')) === $fishId && $fishId > 0;
    }

    /**
     * 使用者從選單選了第 $index 個拼字。
     *
     * @param  string[]  $currentNames  目前魚名的拆分結果
     * @return string 所選拼字
     *
     * @throws \DomainException 訊息就是要回給使用者的話（流程過期，或名稱已變更）
     */
    public function chooseName(string $userId, int $fishId, int $index, array $currentNames): string
    {
        $choices = Cache::get($this->key($userId, 'audio_choices'));
        // 已經選過拼字（之後的階段）就不能再改選：舊選單的按鈕一律過期
        if (! $this->owns($userId, $fishId) || $this->selectedName($userId) !== null || ! is_array($choices) || ! isset($choices[$index])) {
            throw new \DomainException(self::MESSAGE_EXPIRED);
        }
        if (array_values($currentNames) !== $choices) {
            throw new \DomainException(self::MESSAGE_NAME_CHANGED);
        }
        $this->put($userId, 'audio_name', $choices[$index]);
        $this->touch($userId);

        return $choices[$index];
    }

    /** 可以錄音（或重錄）：流程是這隻魚、已選過部落，多名稱的魚也已選過拼字。 */
    public function canRecord(string $userId, int $fishId): bool
    {
        return $this->owns($userId, $fishId)
            && Cache::get($this->key($userId, 'audio_tribe')) !== null
            && (Cache::get($this->key($userId, 'audio_choices')) === null || $this->selectedName($userId) !== null);
    }

    public function selectedName(string $userId): ?string
    {
        return Cache::get($this->key($userId, 'audio_name'));
    }

    /** 流程往下走一步時延長期限（只延長還在的暫存）。 */
    public function touch(string $userId): void
    {
        foreach (['audio_fish', 'audio_choices', 'audio_name', 'audio_mode'] as $name) {
            $value = Cache::get($this->key($userId, $name));
            if ($value !== null) {
                $this->put($userId, $name, $value);
            }
        }
    }

    public function clear(string $userId): void
    {
        foreach (['audio_fish', 'audio_choices', 'audio_name', 'audio_mode', 'audio_tribe', 'adding_audio', 'pending_audio_fish'] as $name) {
            Cache::forget($this->key($userId, $name));
        }
    }

    private function put(string $userId, string $name, mixed $value): void
    {
        Cache::put($this->key($userId, $name), $value, now()->addMinutes(self::TTL_MINUTES));
    }

    private function key(string $userId, string $name): string
    {
        return "line_user_{$userId}_{$name}";
    }
}
