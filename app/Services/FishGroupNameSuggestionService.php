<?php

namespace App\Services;

use App\Models\Fish;
use App\Models\FishGroup;
use Illuminate\Support\Facades\DB;

/** 總稱列表頁的「建議新增的總稱」：只在讀取時即時計算，不存結果。 */
class FishGroupNameSuggestionService
{
    /** 同名的魚至少幾條才建議開總稱 */
    public const MIN_FISH = 2;

    public function __construct(private readonly FishGroupSuggestionService $suggestions) {}

    /**
     * 還沒分組、未刪除的魚裡，名字完全一樣的至少兩條、而且還沒有同名總稱的名字。
     *
     * @return array<string,array{key:string,name:string,fish_ids:list<int>}> 以名字的比對值為鍵
     */
    private function candidates(): array
    {
        $groups = [];

        Fish::query()->whereNull('fish_group_id')->orderBy('id')->select(['id', 'name'])
            ->each(function (Fish $fish) use (&$groups) {
                foreach ($this->suggestions->nameParts($fish->name) as $part) {
                    $key = FishGroup::keyFor($part);
                    $groups[$key] ??= ['key' => $key, 'name' => $part, 'fish_ids' => []];
                    // 同一條魚裡同一個名字出現多次只算一條
                    if (! in_array($fish->id, $groups[$key]['fish_ids'], true)) {
                        $groups[$key]['fish_ids'][] = $fish->id;
                    }
                }
            });

        $taken = array_flip(FishGroup::query()->pluck('name_key')->all());

        return array_filter(
            $groups,
            fn (array $group) => count($group['fish_ids']) >= self::MIN_FISH && ! isset($taken[$group['key']])
        );
    }

    /** 條數多的在前，同條數依名字（不分大小寫） */
    private function sorted(array $candidates): array
    {
        uasort($candidates, fn (array $a, array $b) => count($b['fish_ids']) <=> count($a['fish_ids']) ?: strcmp($a['key'], $b['key']));

        return array_values($candidates);
    }

    /** @return array{suggestions:list<array>,dismissed:list<array>} */
    public function forIndex(): array
    {
        $candidates = $this->candidates();
        $dismissals = DB::table('fish_group_name_dismissals')->pluck('id', 'name_key')->all();

        $shown = $this->sorted(array_diff_key($candidates, $dismissals));
        $skipped = $this->sorted(array_intersect_key($candidates, $dismissals));

        $fishById = Fish::query()
            ->whereIn('id', collect([...$shown, ...$skipped])->pluck('fish_ids')->flatten()->unique()->all())
            ->with('displayCaptureRecord')
            ->get()
            ->keyBy('id');

        return [
            'suggestions' => array_map(fn (array $c) => [
                'key' => $c['key'],
                'name' => $c['name'],
                'count' => count($c['fish_ids']),
                'fish' => array_map(fn (int $id) => $this->suggestions->fishSummary($fishById[$id]), $c['fish_ids']),
            ], $shown),
            'dismissed' => array_map(fn (array $c) => [
                'id' => $dismissals[$c['key']],
                'name' => $c['name'],
                'count' => count($c['fish_ids']),
            ], $skipped),
        ];
    }

    /** 魚名拆開後，有沒有一個名字和這個名稱的比對值一樣 */
    public function fishHasName(Fish $fish, string $nameKey): bool
    {
        foreach ($this->suggestions->nameParts($fish->name) as $part) {
            if (FishGroup::keyFor($part) === $nameKey) {
                return true;
            }
        }

        return false;
    }
}
