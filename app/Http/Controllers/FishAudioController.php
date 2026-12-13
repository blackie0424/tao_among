<?php

namespace App\Http\Controllers;

use App\Contracts\StorageServiceInterface;
use App\Models\Fish;
use App\Models\FishAudio;
use App\Services\AudioConfirmService;
use App\Services\FishAudioRecordingService;
use App\Services\FishNameSplitter;
use App\Services\FishService;
use App\Traits\HasFishImageUrl;
use Exception;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use InvalidArgumentException;

class FishAudioController extends BaseController
{
    use HasFishImageUrl;

    /** 新增頁的來源：從魚頁麥克風進來，存檔後回魚頁（其他來源一律回管理發音頁）。 */
    private const FROM_FISH_PAGE = 'fish';

    protected $fishService;

    protected $storageService;

    public function __construct(
        FishService $fishService,
        StorageServiceInterface $storageService,
        private readonly FishAudioRecordingService $recordings,
        private readonly AudioConfirmService $confirmService,
        private readonly FishNameSplitter $splitter,
    ) {
        $this->fishService = $fishService;
        $this->storageService = $storageService;
    }

    /**
     * Show the form for creating a new fish audio
     */
    public function create(Request $request, $fishId)
    {
        $fish = $this->findResourceOrFail(Fish::class, $fishId, '魚類');
        $fishWithUrls = $this->assignFishImage($fish);

        return Inertia::render('CreateFishAudio', [
            'fish' => $fishWithUrls,
            'names' => $this->splitter->split($fish->name),
            // 魚有部落名稱時：各部落的名稱（先選部落，名稱只能選該部落的）；沒有就是 null，照舊用 names
            'tribeNames' => $this->tribeNamesFor($fish),
            'spokenTribe' => $request->query('tribe'),
            'spokenName' => $request->query('name'),
            'from' => $request->query('from') === self::FROM_FISH_PAGE ? self::FROM_FISH_PAGE : null,
            'tribes' => config('fish_options.tribes', []),
            'maxSeconds' => FishAudio::MAX_DURATION_MS / 1000,
        ]);
    }

    /**
     * Display the audio list page for a specific fish
     */
    public function audioList($fishId)
    {
        try {
            $fish = $this->findResourceOrFail(Fish::class, $fishId, '魚類');
            $fish->load(['audios' => fn ($q) => $q->with('recorder:id,name')]);
            $fish->audios->each->makeVisible('recorded_by');

            $fishWithUrls = $this->assignFishImage($fish);
            $grouped = $this->recordings->groupsFor($fish);

            $this->logOperation('Audio list viewed', [
                'fish_id' => $fishId,
                'audios_count' => $fish->audios->count(),
            ]);

            return Inertia::render('FishAudioList', [
                'fish' => $fishWithUrls,
                'tribeMode' => $grouped['tribe_mode'],
                'audioGroups' => collect($grouped['groups'])
                    ->map(fn ($g) => ['tribe' => $g['tribe'], 'name' => $g['name'], 'audios' => $g['audios']->map(fn ($a) => $this->withRecorder($a))->values()])
                    ->values(),
                'unassignedAudios' => $grouped['unassigned']->map(fn ($a) => $this->withRecorder($a))->values(),
                'tribes' => config('fish_options.tribes', []),
                'tribeNames' => $this->tribeNamesFor($fish),
            ]);
        } catch (Exception $e) {
            return $this->handleControllerError($e, '無法載入發音列表');
        }
    }

    /**
     * Show the form for editing the specified audio
     */
    public function editAudio($fishId, $audioId)
    {
        try {
            $fish = $this->findResourceOrFail(Fish::class, $fishId, '魚類');
            $audio = $this->findRelatedResourceOrFail(FishAudio::class, [
                'fish_id' => $fishId,
                'id' => $audioId,
            ], '發音資料');
            $audio->load('recorder:id,name')->makeVisible('recorded_by');

            $this->logOperation('Audio edit form accessed', [
                'fish_id' => $fishId,
                'audio_id' => $audioId,
            ]);

            return Inertia::render('Fish/EditAudio', [
                'fish' => $this->assignFishImage($fish),
                'audio' => $this->withRecorder($audio),
                'tribes' => config('fish_options.tribes', []),
                'tribeNames' => $this->tribeNamesFor($fish),
                'maxSeconds' => FishAudio::MAX_DURATION_MS / 1000,
            ]);
        } catch (Exception $e) {
            return $this->handleControllerError($e, '無法載入編輯頁面');
        }
    }

    /**
     * 編輯一段錄音：只能改部落、換音檔（名稱不可改；name 一律是實際檔名）。
     * 換音檔走「暫存簽名 → PUT → 這裡確認」，pending_filename 為暫存檔名。
     */
    public function updateAudio(Request $request, $fishId, $audioId)
    {
        try {
            $this->findResourceOrFail(Fish::class, $fishId, '魚類');
            $audio = $this->findRelatedResourceOrFail(FishAudio::class, [
                'fish_id' => $fishId,
                'id' => $audioId,
            ], '發音資料');

            $validated = $this->validateRequest($request, [
                'tribe' => ['required', Rule::in(config('fish_options.tribes', []))],
                'name' => ['nullable', 'string'],
                'pending_filename' => ['nullable', 'string', 'regex:'.FishAudio::filenamePattern()],
                'duration_ms' => ['required_with:pending_filename', 'nullable', 'integer', 'min:1', 'max:'.FishAudio::MAX_DURATION_MS],
            ]);

            try {
                if (! empty($validated['pending_filename'])) {
                    // 換音檔與改部落在同一個交易內完成（失敗時一起回滾並刪掉已複製的檔）
                    $this->confirmService->replace($audio, $request->user()->id, $validated['pending_filename'], $validated['duration_ms'], $validated['tribe'], $validated['name'] ?? null);
                } elseif (isset($validated['name'])) {
                    $this->recordings->assignName($audio, $validated['name'], $validated['tribe']);
                } else {
                    $this->recordings->updateTribe($audio, $validated['tribe']);
                }
            } catch (InvalidArgumentException $e) {
                throw ValidationException::withMessages(['tribe' => $e->getMessage()]);
            }

            $this->logOperation('Audio updated successfully', ['fish_id' => $fishId, 'audio_id' => $audioId]);

            return redirect("/fish/{$fishId}/audio-list")->with('success', '發音資料已成功更新');
        } catch (Exception $e) {
            return $this->handleControllerError($e, '更新發音資料失敗');
        }
    }

    /**
     * 把一段錄音（通常是舊資料的未對應名稱）指派到這隻魚目前的某個名稱。
     */
    public function assignName(Request $request, $fishId, $audioId)
    {
        try {
            $this->findResourceOrFail(Fish::class, $fishId, '魚類');
            $audio = $this->findRelatedResourceOrFail(FishAudio::class, [
                'fish_id' => $fishId,
                'id' => $audioId,
            ], '發音資料');
            $validated = $this->validateRequest($request, [
                'name' => ['required', 'string'],
                'tribe' => ['nullable', Rule::in(config('fish_options.tribes', []))],
            ]);

            try {
                $this->recordings->assignName($audio, $validated['name'], $validated['tribe'] ?? null);
            } catch (InvalidArgumentException $e) {
                throw ValidationException::withMessages(['name' => $e->getMessage()]);
            }

            return redirect("/fish/{$fishId}/audio-list")->with('success', '已指派名稱');
        } catch (Exception $e) {
            return $this->handleControllerError($e, '指派名稱失敗');
        }
    }

    /**
     * Remove the specified audio from storage
     */
    public function destroyAudio($fishId, $audioId)
    {
        try {
            $this->findResourceOrFail(Fish::class, $fishId, '魚類');
            $audio = $this->findRelatedResourceOrFail(FishAudio::class, [
                'fish_id' => $fishId,
                'id' => $audioId,
            ], '發音資料');

            // 軟刪除；音檔由 FishAudio 的 deleting 事件刪除；刪的是主要發音那段時指標一併調整
            $this->recordings->delete($audio);

            $this->logOperation('Audio deleted successfully', ['fish_id' => $fishId, 'audio_id' => $audioId]);

            return redirect("/fish/{$fishId}/audio-list")->with('success', '發音資料已成功刪除');
        } catch (Exception $e) {
            return $this->handleControllerError($e, '刪除發音資料失敗');
        }
    }

    /**
     * Update the fish's main audio filename
     * Set the selected audio as the base/main audio for the fish
     */
    public function updateAudioFilename(Request $request, $fishId, $audioId)
    {
        try {
            $fish = Fish::findOrFail($fishId);
            $audio = $fish->audios()->where('id', $audioId)->firstOrFail();

            try {
                // 成為所屬拼字的主要發音（同拼字其他段取消），fish.audio_filename 一併指向它
                $this->recordings->setPrimary($audio);
            } catch (InvalidArgumentException $e) {
                throw ValidationException::withMessages(['audio' => $e->getMessage()]);
            }

            $this->logOperation('Primary audio updated', ['fish_id' => $fishId, 'audio_id' => $audioId, 'audio_name' => $audio->name]);

            return redirect("/fish/{$fishId}/audio-list")->with('success', '魚類發音更新成功');
        } catch (Exception $e) {
            return $this->handleControllerError($e, '更新魚類發音失敗');
        }
    }

    /** 魚有部落名稱時：各部落的名稱（依部落順序）；沒有部落名稱的魚回傳 null，畫面照舊用魚名拆出的名稱。 */
    private function tribeNamesFor(Fish $fish): ?array
    {
        if (! $this->recordings->hasTribeNames($fish)) {
            return null;
        }

        return collect(config('fish_options.tribes', []))
            ->mapWithKeys(fn ($tribe) => [$tribe => $this->recordings->namesOfTribe($fish, $tribe)])
            ->all();
    }

    /** 田調人員專用頁面的錄音資料：附錄音者名稱（空＝未記錄）。 */
    private function withRecorder(FishAudio $audio): array
    {
        return $audio->makeVisible('recorded_by')->toArray() + ['recorder_name' => $audio->recorder?->name];
    }
}
