<?php

namespace App\Http\Controllers;

use App\Models\Fish;
use App\Models\FishGroup;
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
        ]);
    }

    /** 預載展示用的捕獲紀錄，display_image_url 才會用到使用者選的圖，且不逐筆查詢 */
    private function withDisplayImage(Builder|HasMany $query): Builder|HasMany
    {
        return $query->with('displayCaptureRecord');
    }

    /** @return list<array{id:int,name:string,image_url:string}> 依名稱不分大小寫排序 */
    private function summaries(Collection $fish): array
    {
        return $fish
            ->sortBy(fn (Fish $item) => mb_strtolower((string) $item->name), SORT_STRING)
            ->map(fn (Fish $item) => ['id' => $item->id, 'name' => $item->name, 'image_url' => $item->display_image_url])
            ->values()
            ->all();
    }
}
