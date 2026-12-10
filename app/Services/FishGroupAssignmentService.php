<?php

namespace App\Services;

use App\Models\Fish;
use Closure;
use Illuminate\Support\Facades\DB;

/**
 * 把魚放進總稱時共用的做法（採用推薦、開總稱並放入）：依編號由小到大鎖魚、分類、寫入、組跳過訊息。
 * 一律在呼叫端的交易裡使用；資格判斷與交易的其他步驟由呼叫端決定。
 */
class FishGroupAssignmentService
{
    /**
     * 鎖住這些魚（含已軟刪除的），逐條依送出當下的資料分類。
     *
     * @param  list<int>  $fishIds
     * @param  Closure(Fish):bool  $isEligible  這條魚（未分組、未刪除）是否仍符合放進去的資格
     * @param  int|null  $ownGroupId  已在這個總稱的魚靜默略過（不算失敗、不列出）
     * @return array{added:list<int>,in_other_group:list<string>,gone:list<string>,ineligible:list<string>}
     */
    public function classify(array $fishIds, Closure $isEligible, ?int $ownGroupId = null): array
    {
        $found = Fish::withTrashed()->whereIn('id', $fishIds)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
        $result = ['added' => [], 'in_other_group' => [], 'gone' => [], 'ineligible' => []];

        foreach ($fishIds as $fishId) {
            $fish = $found->get($fishId);
            if (! $fish || $fish->trashed()) {
                $result['gone'][] = $fish?->name ?? "編號 {$fishId}";
            } elseif ($ownGroupId !== null && $fish->fish_group_id === $ownGroupId) {
                continue;
            } elseif ($fish->fish_group_id !== null) {
                $result['in_other_group'][] = $fish->name;
            } elseif ($isEligible($fish)) {
                $result['added'][] = $fish->id;
            } else {
                $result['ineligible'][] = $fish->name;
            }
        }

        return $result;
    }

    /** @param  list<int>  $fishIds */
    public function assign(int $groupId, array $fishIds): void
    {
        if ($fishIds !== []) {
            DB::table('fish')->whereIn('id', $fishIds)->update(['fish_group_id' => $groupId]);
        }
    }

    /**
     * 幾種跳過原因各一則，魚名之間用「、」。
     *
     * @param  string  $ineligibleLead  資格不符那一則的開頭（兩條路徑措辭不同），例如「這幾條已不符合推薦…，沒有加入：」
     * @return list<string>
     */
    public function skippedMessages(array $classified, string $ineligibleLead): array
    {
        return array_values(array_filter([
            $classified['in_other_group'] ? '這幾條已經在別的總稱，沒有加入：'.implode('、', $classified['in_other_group']) : null,
            $classified['gone'] ? '這幾條魚已不存在，沒有加入：'.implode('、', $classified['gone']) : null,
            $classified['ineligible'] ? $ineligibleLead.implode('、', $classified['ineligible']) : null,
        ]));
    }
}
