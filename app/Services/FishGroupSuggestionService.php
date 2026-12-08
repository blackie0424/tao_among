<?php

namespace App\Services;

use App\Models\Fish;
use App\Models\FishGroup;

/** 依名字推薦還沒分組的魚給某個總稱：只在讀取時即時計算，不存結果。 */
class FishGroupSuggestionService
{
    private const NAME_SEPARATOR = '、';

    private const WORD_SEPARATOR = '/[\s\x{3000}\x{00A0}]+/u';

    /** @return array{id:int,name:string,image_url:string} */
    public function fishSummary(Fish $fish): array
    {
        return ['id' => $fish->id, 'name' => $fish->name, 'image_url' => $fish->display_image_url];
    }

    /**
     * 名字對得上的原因；對不上回 null。同時符合多種時取排前面的：整個魚名一樣、某個名字一樣、含完整的字。
     */
    public function reasonFor(string $groupName, string $fishName): ?string
    {
        $groupKey = FishGroup::keyFor($groupName);
        if ($groupKey === '') {
            return null;
        }

        if (FishGroup::keyFor($fishName) === $groupKey) {
            return '名字完全一樣';
        }

        $parts = $this->nameParts($fishName);
        foreach ($parts as $part) {
            if (FishGroup::keyFor($part) === $groupKey) {
                return "「{$part}」這個名字一樣";
            }
        }

        $groupWords = $this->words($groupKey);
        foreach ($parts as $part) {
            if ($this->containsWordsInOrder($this->words(FishGroup::keyFor($part)), $groupWords)) {
                return "名字裡有「{$groupName}」這個字";
            }
        }

        return null;
    }

    /** 送出當下的資格檢查：魚存在、未分組、名字對得上、這個總稱沒有排除它 */
    public function isStillSuggested(FishGroup $group, Fish $fish): bool
    {
        return $fish->fish_group_id === null
            && $this->reasonFor($group->name, $fish->name) !== null
            && ! $group->excludedFish()->whereKey($fish->id)->exists();
    }

    /** @return list<array{id:int,name:string,image_url:string,reason:string}> 依魚編號由小到大 */
    public function suggestionsFor(FishGroup $group): array
    {
        $excludedIds = $group->excludedFish()->pluck('fish.id')->all();
        $suggestions = [];

        Fish::query()
            ->whereNull('fish_group_id')
            ->whereNotIn('id', $excludedIds)
            ->with('displayCaptureRecord')
            ->orderBy('id')
            ->each(function (Fish $fish) use ($group, &$suggestions) {
                $reason = $this->reasonFor($group->name, $fish->name);
                if ($reason !== null) {
                    $suggestions[] = $this->fishSummary($fish) + ['reason' => $reason];
                }
            });

        return $suggestions;
    }

    /** @return list<array{id:int,name:string,image_url:string}> */
    public function excludedFor(FishGroup $group): array
    {
        return $group->excludedFish()->with('displayCaptureRecord')->orderBy('fish.id')->get()
            ->map(fn (Fish $fish) => $this->fishSummary($fish))
            ->values()
            ->all();
    }

    /** @return list<string> 魚名用「、」拆開、去掉前後空白，空片段不要 */
    private function nameParts(string $fishName): array
    {
        $parts = array_map(FishGroup::normalizeName(...), explode(self::NAME_SEPARATOR, $fishName));

        return array_values(array_filter($parts, fn (string $part) => $part !== ''));
    }

    /** @return list<string> */
    private function words(string $text): array
    {
        return preg_split(self::WORD_SEPARATOR, $text, -1, PREG_SPLIT_NO_EMPTY) ?: [];
    }

    /** 總稱的字是否連續、依序、完整地出現在名字的字裡 */
    private function containsWordsInOrder(array $nameWords, array $groupWords): bool
    {
        $length = count($groupWords);
        for ($start = 0; $start + $length <= count($nameWords); $start++) {
            if (array_slice($nameWords, $start, $length) === $groupWords) {
                return true;
            }
        }

        return false;
    }
}
