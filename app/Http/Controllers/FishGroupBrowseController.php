<?php

namespace App\Http\Controllers;

use App\Models\Fish;
use App\Models\FishGroup;
use App\Models\TribalClassification;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;
use Inertia\Inertia;
use Inertia\Response;

/** 給瀏覽者以上看的唯讀樹狀分組頁：有魚的總稱與底下的魚，最後是未分組的魚。 */
class FishGroupBrowseController extends Controller
{
    public function index(): Response
    {
        $groups = FishGroup::has('fish')
            ->with(['fish' => fn ($query) => $this->withDisplayImage($query)])
            ->get()
            ->sortBy('name_key', SORT_STRING)
            ->map(fn (FishGroup $group) => [
                'id' => $group->id,
                'name' => $group->name,
                'fish_count' => $group->fish->count(),
                'fish' => $this->summaries($group->fish),
            ])
            ->values();

        $ungrouped = $this->withDisplayImage(Fish::query()->whereNull('fish_group_id'))->get();

        return Inertia::render('FishGroups/Index', [
            'groups' => $groups,
            'ungrouped' => $this->summaries($ungrouped),
            'tribe_count' => count(config('fish_options.tribes')),
        ]);
    }

    /** 預載展示用的捕獲紀錄與部落分類：display_image_url 才會用到使用者選的圖，且不逐筆查詢 */
    private function withDisplayImage(Builder|HasMany $query): Builder|HasMany
    {
        return $query->with(['displayCaptureRecord', 'tribalClassifications']);
    }

    /** @return list<array{id:int,name:string,image_url:string,tribal_classifications:list<array>}> 依名稱不分大小寫排序 */
    private function summaries(Collection $fish): array
    {
        return $fish
            ->sortBy(fn (Fish $item) => mb_strtolower((string) $item->name), SORT_STRING)
            ->map(fn (Fish $item) => [
                'id' => $item->id,
                'name' => $item->name,
                'image_url' => $item->display_image_url,
                'tribal_classifications' => $this->recordedClassifications($item->tribalClassifications),
            ])
            ->values()
            ->all();
    }

    /**
     * 只留「有紀錄」的部落：飲食分類、處理方式至少一項有值（只有 notes 不算），依設定檔的部落順序；不帶 notes。
     *
     * @return list<array{tribe:string,food_category:string,processing_method:string}>
     */
    private function recordedClassifications(Collection $classifications): array
    {
        $order = array_flip(config('fish_options.tribes'));

        return $classifications
            ->filter(fn (TribalClassification $row) => filled($row->food_category) || filled($row->processing_method))
            ->sortBy(fn (TribalClassification $row) => $order[$row->tribe] ?? PHP_INT_MAX)
            ->map(fn (TribalClassification $row) => [
                'tribe' => $row->tribe,
                'food_category' => (string) $row->food_category,
                'processing_method' => (string) $row->processing_method,
            ])
            ->values()
            ->all();
    }
}
