<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Fish;
use App\Models\FishGroup;
use App\Services\FishGroupSuggestionService;
use Illuminate\Database\QueryException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** 總稱編輯頁的推薦：採用、標成「不是這組」、恢復推薦（田調人員以上）。 */
class FishGroupSuggestionController extends Controller
{
    public const ALL_ALREADY_MEMBERS_MESSAGE = '勾選的魚都已經在這個總稱裡';

    public const FISH_GONE_MESSAGE = '這條魚已不存在';

    public function __construct(private readonly FishGroupSuggestionService $suggestions) {}

    public function accept(Request $request, int $id): RedirectResponse
    {
        $fishIds = $request->validate([
            'fish_ids' => ['required', 'array', 'min:1'],
            'fish_ids.*' => ['integer'],
        ], [
            'fish_ids.required' => '請至少勾一條魚',
            'fish_ids.min' => '請至少勾一條魚',
            'fish_ids.*.integer' => '魚的編號不正確',
        ])['fish_ids'];

        try {
            $result = $this->adopt($id, array_values(array_unique($fishIds)));
        } catch (QueryException $e) {
            // 檢查之後、寫入之前總稱被別人刪除：外鍵擋下寫入，當作總稱已不存在
            if (! str_contains(strtolower($e->getMessage()), 'foreign key')) {
                throw $e;
            }

            return $this->groupGone();
        }

        if ($result === null) {
            return $this->groupGone();
        }

        $redirect = redirect()->route('admin.fish-groups.edit', $id);
        $added = count($result['added']);
        if ($added > 0) {
            $redirect->with('success', "已加入 {$added} 條魚");
        } elseif ($result['skipped'] === []) {
            $redirect->with('error', self::ALL_ALREADY_MEMBERS_MESSAGE);
        }
        if ($result['skipped'] !== []) {
            // 幾種跳過原因各一行，畫面照行拆開
            $redirect->withErrors(['skipped' => implode("\n", $result['skipped'])]);
        }

        return $redirect;
    }

    public function exclude(Request $request, int $id): RedirectResponse
    {
        $fishId = (int) $request->validate(['fish_id' => ['required', 'integer']])['fish_id'];

        $group = FishGroup::find($id);
        if (! $group) {
            return $this->groupGone();
        }
        if (! Fish::whereKey($fishId)->exists()) {
            return redirect()->route('admin.fish-groups.edit', $id)->with('error', self::FISH_GONE_MESSAGE);
        }

        try {
            DB::table('fish_group_exclusions')->insertOrIgnore([
                'fish_group_id' => $group->id,
                'fish_id' => $fishId,
                'created_at' => now(),
            ]);
        } catch (QueryException $e) {
            // 檢查之後總稱或魚被刪除：外鍵擋下寫入。總稱不見回列表；魚不見回編輯頁
            if (! str_contains(strtolower($e->getMessage()), 'foreign key')) {
                throw $e;
            }
            if (! FishGroup::whereKey($id)->exists()) {
                return $this->groupGone();
            }

            return redirect()->route('admin.fish-groups.edit', $id)->with('error', self::FISH_GONE_MESSAGE);
        }

        return redirect()->route('admin.fish-groups.edit', $id);
    }

    public function restore(int $id, int $fishId): RedirectResponse
    {
        DB::table('fish_group_exclusions')->where('fish_group_id', $id)->where('fish_id', $fishId)->delete();

        // 寫入之後才確認總稱還在：刪除時總稱若剛好被別人刪掉，不能導向已不存在的編輯頁
        if (! FishGroup::whereKey($id)->exists()) {
            return $this->groupGone();
        }

        return redirect()->route('admin.fish-groups.edit', $id);
    }

    /**
     * 同一個交易裡先鎖總稱、再鎖魚，用送出當下的資料逐條重新檢查，只加入仍符合推薦資格的。
     *
     * @param  list<int>  $fishIds
     * @return array{added:list<int>,skipped:list<string>}|null 總稱已不存在回 null
     */
    private function adopt(int $groupId, array $fishIds): ?array
    {
        return DB::transaction(function () use ($groupId, $fishIds) {
            $group = FishGroup::whereKey($groupId)->lockForUpdate()->first();
            if (! $group) {
                return null;
            }

            $found = Fish::withTrashed()->whereIn('id', $fishIds)->lockForUpdate()->get()->keyBy('id');
            $added = [];
            $inOtherGroup = [];
            $gone = [];
            $notSuggested = [];

            foreach ($fishIds as $fishId) {
                $fish = $found->get($fishId);
                if (! $fish || $fish->trashed()) {
                    $gone[] = $fish?->name ?? "編號 {$fishId}";
                } elseif ($fish->fish_group_id === $group->id) {
                    continue; // 已在本組（例如另一人剛採用）：靜默略過
                } elseif ($fish->fish_group_id !== null) {
                    $inOtherGroup[] = $fish->name;
                } elseif ($this->suggestions->isStillSuggested($group, $fish)) {
                    $added[] = $fish->id;
                } else {
                    $notSuggested[] = $fish->name;
                }
            }

            if ($added !== []) {
                DB::table('fish')->whereIn('id', $added)->update(['fish_group_id' => $group->id]);
            }

            return ['added' => $added, 'skipped' => array_values(array_filter([
                $inOtherGroup ? '這幾條已經在別的總稱，沒有加入：'.implode('、', $inOtherGroup) : null,
                $gone ? '這幾條魚已不存在，沒有加入：'.implode('、', $gone) : null,
                $notSuggested ? '這幾條已不符合推薦（改名或已排除），沒有加入：'.implode('、', $notSuggested) : null,
            ]))];
        });
    }

    private function groupGone(): RedirectResponse
    {
        return redirect()->route('admin.fish-groups.index')->with('error', FishGroup::GONE_MESSAGE);
    }
}
