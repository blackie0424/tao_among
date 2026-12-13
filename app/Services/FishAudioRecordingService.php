<?php

namespace App\Services;

use App\Contracts\StorageServiceInterface;
use App\Models\Fish;
use App\Models\FishAudio;
use App\Models\FishTribeName;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * 發音錄音的寫入與整理（網頁與 LINE 共用）。
 * fish_audios：name＝檔名、locate＝部落、spoken_name＝對應魚名拆出的哪個名稱。
 */
class FishAudioRecordingService
{
    public function __construct(
        private readonly StorageServiceInterface $storage,
        private readonly FishNameSplitter $splitter,
    ) {}

    /**
     * 新增一段錄音；同名稱同部落已有紀錄時也是新增一筆，不覆蓋。
     * $spokenName 為 null（LINE 在選名稱流程上線前的過渡）：單一名稱的魚自動帶入該名稱，多名稱的魚留空（歸未對應名稱）。
     * 網頁新增必填名稱，由呼叫端驗證後傳入。
     * 主要發音設定維持現狀：新增時指向新檔（是否改變見 #174）。
     */
    public function create(Fish $fish, ?string $spokenName, string $tribe, string $filename, ?int $durationMs, ?int $recordedBy): FishAudio
    {
        $this->assertTribe($tribe);

        return DB::transaction(function () use ($fish, $spokenName, $tribe, $filename, $durationMs, $recordedBy) {
            // 先鎖魚、鎖後重讀再驗證：表單或 LINE 暫存的名稱可能已被改掉、刪掉
            $fish = Fish::lockForUpdate()->findOrFail($fish->id);
            $spokenName = $this->resolveSpokenName($fish, $spokenName, $tribe);
            $audio = FishAudio::create([
                'fish_id' => $fish->id,
                'name' => $filename,
                'locate' => $tribe,
                'spoken_name' => $spokenName,
                'duration' => $durationMs,
                'recorded_by' => $recordedBy,
            ]);
            $fish->update(['audio_filename' => $filename]);

            return $audio;
        });
    }

    /**
     * 換音檔：換的是主要發音檔時，指標同交易改為新檔名。
     * 舊檔等最外層交易提交後才刪；外層回滾時資料仍指向舊檔，舊檔要還在。
     */
    public function replaceFile(FishAudio $audio, string $newFilename, ?int $durationMs): FishAudio
    {
        $oldFilename = $audio->name;

        DB::transaction(function () use (&$audio, $newFilename, $durationMs, &$oldFilename) {
            // 與其他寫入入口相同的鎖定順序（先魚、再錄音），鎖後重讀：舊檔名要以最新的為準
            Fish::lockForUpdate()->find($audio->fish_id);
            $audio = FishAudio::lockForUpdate()->find($audio->id) ?? throw new InvalidArgumentException('找不到這段錄音（可能已被刪除）');
            $oldFilename = $audio->name;
            $audio->update(['name' => $newFilename, 'duration' => $durationMs]);
            Fish::where('id', $audio->fish_id)
                ->where('audio_filename', $oldFilename)
                ->update(['audio_filename' => $newFilename]);
        });

        if ($oldFilename !== $newFilename) {
            DB::afterCommit(fn () => $this->storage->delete($this->storage->getAudioFolder().'/'.$oldFilename));
        }

        return $audio->fresh();
    }

    /**
     * 改部落。魚有部落名稱時，這段錄音的名稱必須是新部落的名稱（否則請用 assignName 同時改名稱），
     * 部落有改變就清除主要發音標記（fish.audio_filename 不動）；沒有部落名稱的魚照舊只改部落。
     */
    public function updateTribe(FishAudio $audio, string $tribe): FishAudio
    {
        $this->assertTribe($tribe);

        return DB::transaction(function () use ($audio, $tribe) {
            [$fish, $audio] = $this->lockedFishAndAudio($audio);
            if (! $this->hasTribeNames($fish)) {
                $audio->update(['locate' => $tribe]);

                return $audio->fresh();
            }
            if ($audio->locate !== $tribe) {
                if ($audio->spoken_name === null || ! $this->tribeHasName($fish, $tribe, $audio->spoken_name)) {
                    throw new InvalidArgumentException('這個部落沒有這段錄音的名稱，請同時選擇這個部落的名稱');
                }
                $audio->update(['locate' => $tribe, 'is_primary' => false]);
            }

            return $audio->fresh();
        });
    }

    /**
     * 指派（或改派）到該魚目前存在的名稱。
     * 會改變拼字或主要發音的路徑（這裡與 setPrimary）都先鎖住魚、鎖後重新讀取錄音與魚再驗證，
     * 才不會用過期的拼字操作（並發的改派、刪除、改名）。
     */
    public function assignName(FishAudio $audio, string $spokenName, ?string $tribe = null): FishAudio
    {
        return DB::transaction(function () use ($audio, $spokenName, $tribe) {
            [$fish, $audio] = $this->lockedFishAndAudio($audio);
            if ($this->hasTribeNames($fish)) {
                // 部落名稱模式：（部落、名稱）必須是這條魚的部落名稱；部落或名稱有改變就清除主要發音標記
                $tribe ??= (string) $audio->locate;
                $this->assertTribe($tribe);
                $this->assertTribeHasName($fish, $tribe, $spokenName);
                $changed = $tribe !== $audio->locate || $spokenName !== $audio->spoken_name;
                $audio->update(['locate' => $tribe, 'spoken_name' => $spokenName, 'is_primary' => $changed ? false : $audio->is_primary]);

                return $audio->fresh();
            }
            if ($tribe !== null) {
                $this->assertTribe($tribe);
                $audio->update(['locate' => $tribe]);
            }
            $this->assertNameBelongsToFish($fish, $spokenName);
            // 改派到別的拼字時，原本的主要發音標記一併清除（否則新拼字可能出現兩個主要發音）
            $audio->update(['spoken_name' => $spokenName, 'is_primary' => $audio->spoken_name === $spokenName ? $audio->is_primary : false]);

            return $audio->fresh();
        });
    }

    /**
     * 指定這段錄音為它所屬拼字的主要發音（同拼字其他段取消）；沒有拼字（未對應名稱）的錄音要先指派名稱。
     * fish.audio_filename 一併指向它：LINE 播放與舊資料回退仍用這個欄位。
     */
    public function setPrimary(FishAudio $audio): FishAudio
    {
        return DB::transaction(function () use ($audio) {
            [$fish, $audio] = $this->lockedFishAndAudio($audio);
            if ($this->hasTribeNames($fish)) {
                return $this->setPrimaryByTribeAndName($fish, $audio);
            }
            if ($audio->spoken_name === null || ! in_array($audio->spoken_name, $this->splitter->split($fish->name), true)) {
                throw new InvalidArgumentException('這段錄音還沒有對應的名稱，請先指派名稱');
            }

            // 同拼字要「完全相同的字串」才算：資料庫的字串比對可能不分大小寫（MySQL），所以在這裡比對，不用 where
            $sameSpellingPrimaryIds = FishAudio::where('fish_id', $fish->id)->where('is_primary', true)->where('id', '!=', $audio->id)
                ->get(['id', 'spoken_name'])
                ->filter(fn (FishAudio $other) => $other->spoken_name === $audio->spoken_name)
                ->pluck('id');
            FishAudio::whereIn('id', $sameSpellingPrimaryIds)->update(['is_primary' => false]);
            $audio->update(['is_primary' => true]);
            $fish->update(['audio_filename' => $audio->name]);

            return $audio->fresh();
        });
    }

    /** 鎖住魚，鎖後重新讀取魚與這段錄音（已被刪除就拒絕），回傳最新的資料。 */
    private function lockedFishAndAudio(FishAudio $audio): array
    {
        $fish = Fish::lockForUpdate()->findOrFail($audio->fish_id);
        $fresh = FishAudio::lockForUpdate()->find($audio->id);
        if (! $fresh) {
            throw new InvalidArgumentException('找不到這段錄音（可能已被刪除）');
        }

        return [$fish, $fresh];
    }

    /**
     * 軟刪除一段錄音（音檔由 FishAudio 的 deleting 事件刪除）。
     * 刪的是主要發音那段時，指標改指向剩餘最新一段，沒有就清空。
     */
    public function delete(FishAudio $audio): void
    {
        DB::transaction(function () use ($audio) {
            // 與指定、改派相同的鎖定順序（先魚、再錄音），鎖後重新讀取：是不是主要發音要看最新的狀態，
            // 否則刪除可能和同時進行的指定交錯，讓魚的目前發音檔指向剛被刪掉的檔
            $fish = Fish::lockForUpdate()->find($audio->fish_id);
            $current = FishAudio::lockForUpdate()->find($audio->id);
            if (! $current) {
                return; // 已經被刪除了
            }
            $wasMain = $fish && $fish->audio_filename === $current->name;

            $current->delete();

            if ($wasMain) {
                $latest = FishAudio::where('fish_id', $fish->id)->orderByDesc('id')->first();
                $fish->update(['audio_filename' => $latest?->name]);
            }
        });
    }

    /**
     * 依名稱分組：沒有錄音的名稱也列出；名稱欄為空或不在目前魚名內的歸「未對應名稱」。
     * 未對應是讀取時算出來的，魚改名再改回同字串會自動歸回。
     *
     * @return array{groups: array<string, Collection<int, FishAudio>>, unassigned: Collection<int, FishAudio>}
     */
    public function groupByName(Fish $fish): array
    {
        $names = $this->splitter->split($fish->name);
        $audios = FishAudio::where('fish_id', $fish->id)->orderBy('id')->get();

        $groups = [];
        foreach ($names as $name) {
            $groups[$name] = $audios->filter(fn (FishAudio $a) => $a->spoken_name === $name)->values();
        }

        return [
            'groups' => $groups,
            'unassigned' => $audios->filter(fn (FishAudio $a) => ! in_array($a->spoken_name, $names, true))->values(),
        ];
    }

    /**
     * 部落名稱模式：每條魚每個（部落、名稱）最多一段主要發音，不論這一組目前有沒有對上部落名稱。
     * 比對用完整字串（資料庫的字串比對可能不分大小寫），所以在這裡比對。
     */
    private function setPrimaryByTribeAndName(Fish $fish, FishAudio $audio): FishAudio
    {
        if ($audio->spoken_name === null || ! in_array($audio->locate, config('fish_options.tribes', []), true)) {
            throw new InvalidArgumentException('這段錄音還沒有對應的部落與名稱，請先指派');
        }
        $sameGroupPrimaryIds = FishAudio::where('fish_id', $fish->id)->where('is_primary', true)->where('id', '!=', $audio->id)
            ->get(['id', 'locate', 'spoken_name'])
            ->filter(fn (FishAudio $other) => $other->locate === $audio->locate && $other->spoken_name === $audio->spoken_name)
            ->pluck('id');
        FishAudio::whereIn('id', $sameGroupPrimaryIds)->update(['is_primary' => false]);
        $audio->update(['is_primary' => true]);
        $fish->update(['audio_filename' => $audio->name]);

        return $audio->fresh();
    }

    /** 這條魚有沒有任何部落名稱（有就走部落名稱的規則，沒有就照舊用「、」拆出的名稱）。 */
    public function hasTribeNames(Fish $fish): bool
    {
        return FishTribeName::where('fish_id', $fish->id)->exists();
    }

    /** @return list<string> 這個部落的名稱（依建立順序） */
    public function namesOfTribe(Fish $fish, string $tribe): array
    {
        return FishTribeName::where('fish_id', $fish->id)->orderBy('id')->get(['tribe', 'name'])
            ->filter(fn ($row) => $row->tribe === $tribe)->pluck('name')->values()->all();
    }

    private function tribeHasName(Fish $fish, string $tribe, string $name): bool
    {
        return in_array($name, $this->namesOfTribe($fish, $tribe), true);
    }

    private function assertTribeHasName(Fish $fish, string $tribe, string $name): void
    {
        $names = $this->namesOfTribe($fish, $tribe);
        if ($names === []) {
            throw new InvalidArgumentException('這個部落還沒有名稱，請先到部落名稱設定');
        }
        if (! in_array($name, $names, true)) {
            throw new InvalidArgumentException('這個部落沒有這個名稱，請重新選擇');
        }
    }

    /**
     * LINE 選名稱用：魚有部落名稱時是所有部落名稱（相同文字只列一次，依部落順序），否則是「、」拆出的名稱。
     *
     * @return list<string>
     */
    public function selectableNames(Fish $fish): array
    {
        if (! $this->hasTribeNames($fish)) {
            return $this->splitter->split($fish->name);
        }
        $order = array_flip(config('fish_options.tribes', []));
        $rows = FishTribeName::where('fish_id', $fish->id)->orderBy('id')->get(['tribe', 'name'])
            ->sortBy(fn ($row) => $order[$row->tribe] ?? PHP_INT_MAX)->values();

        return array_values(array_unique($rows->pluck('name')->all()));
    }

    /** @return list<string> 有這個名稱的部落（依設定的部落順序） */
    public function tribesWithName(Fish $fish, string $name): array
    {
        $tribes = FishTribeName::where('fish_id', $fish->id)->get(['tribe', 'name'])
            ->filter(fn ($row) => $row->name === $name)->pluck('tribe')->all();

        return array_values(array_filter(config('fish_options.tribes', []), fn ($t) => in_array($t, $tribes, true)));
    }

    /**
     * 管理發音頁的分組。有部落名稱的魚依（部落、名稱）分組，其餘依名稱分組；
     * 沒有對上的錄音歸「未對應」（舊錄音部落為空也在這裡）。
     *
     * @return array{tribe_mode: bool, groups: list<array{tribe: ?string, name: string, audios: Collection<int, FishAudio>}>, unassigned: Collection<int, FishAudio>}
     */
    public function groupsFor(Fish $fish): array
    {
        if (! $this->hasTribeNames($fish)) {
            $grouped = $this->groupByName($fish);

            return [
                'tribe_mode' => false,
                'groups' => collect($grouped['groups'])->map(fn ($audios, $name) => ['tribe' => null, 'name' => (string) $name, 'audios' => $audios])->values()->all(),
                'unassigned' => $grouped['unassigned'],
            ];
        }

        $audios = FishAudio::where('fish_id', $fish->id)->orderBy('id')->get();
        $order = array_flip(config('fish_options.tribes', []));
        $rows = FishTribeName::where('fish_id', $fish->id)->orderBy('id')->get(['tribe', 'name'])
            ->sortBy(fn ($row) => $order[$row->tribe] ?? PHP_INT_MAX)->values();
        $groups = $rows->map(fn ($row) => [
            'tribe' => $row->tribe,
            'name' => $row->name,
            'audios' => $audios->filter(fn (FishAudio $a) => $a->locate === $row->tribe && $a->spoken_name === $row->name)->values(),
        ])->all();

        return [
            'tribe_mode' => true,
            'groups' => $groups,
            'unassigned' => $audios->filter(fn (FishAudio $a) => ! $rows->contains(fn ($row) => $a->locate === $row->tribe && $a->spoken_name === $row->name))->values(),
        ];
    }

    /** 名稱檢查與補齊（見 create 的說明）；不合法就丟 InvalidArgumentException。 */
    public function resolveSpokenName(Fish $fish, ?string $spokenName, ?string $tribe = null): ?string
    {
        if ($tribe !== null && $this->hasTribeNames($fish)) {
            $names = $this->namesOfTribe($fish, $tribe);
            if ($spokenName === null) {
                if (count($names) === 1) {
                    return $names[0];
                }
                throw new InvalidArgumentException($names === [] ? '這個部落還沒有名稱，請先到部落名稱設定' : '這個部落有多個名稱，請先選擇名稱');
            }
            $this->assertTribeHasName($fish, $tribe, $spokenName);

            return $spokenName;
        }
        $names = $this->splitter->split($fish->name);
        if ($names === []) {
            throw new InvalidArgumentException('這隻魚還沒有名稱');
        }
        if ($spokenName === null) {
            return count($names) === 1 ? $names[0] : null;
        }
        $this->assertNameBelongsToFish($fish, $spokenName);

        return $spokenName;
    }

    private function assertNameBelongsToFish(Fish $fish, string $spokenName): void
    {
        if (! in_array($spokenName, $this->splitter->split($fish->name), true)) {
            throw new InvalidArgumentException('名稱不在這隻魚的名稱內');
        }
    }

    private function assertTribe(string $tribe): void
    {
        if (! in_array($tribe, config('fish_options.tribes', []), true)) {
            throw new InvalidArgumentException('部落不在可選的部落內');
        }
    }
}
