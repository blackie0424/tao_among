<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\FishGroupRequest;
use App\Models\Fish;
use App\Models\FishGroup;
use App\Services\FishGroupNameSuggestionService;
use App\Services\FishGroupSuggestionService;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/** 魚類總稱的管理（田調人員以上）。不存在的總稱：頁面回 404，寫入類請求導回列表並帶提示。 */
class FishGroupController extends Controller
{
    private const SEARCH_LIMIT = 20;

    public function __construct(
        private readonly FishGroupSuggestionService $suggestions,
        private readonly FishGroupNameSuggestionService $nameSuggestions,
    ) {}

    public function index(): Response
    {
        $groups = FishGroup::withCount('fish')->get()
            ->sortBy('name_key', SORT_STRING)
            ->map(fn (FishGroup $group) => [
                'id' => $group->id,
                'name' => $group->name,
                'fish_count' => $group->fish_count,
            ])
            ->values();

        $nameSuggestions = $this->nameSuggestions->forIndex();

        return Inertia::render('Admin/FishGroups/Index', [
            'groups' => $groups,
            'name_suggestions' => $nameSuggestions['suggestions'],
            'dismissed_suggestions' => $nameSuggestions['dismissed'],
        ]);
    }

    public function store(FishGroupRequest $request): RedirectResponse
    {
        try {
            $group = FishGroup::create(['name' => $request->validated('name')]);
        } catch (UniqueConstraintViolationException) {
            // 驗證通過後被別人搶先建立同名總稱：和一般重名同一個錯誤
            return back()->withErrors(['name' => FishGroup::DUPLICATE_NAME_MESSAGE])->withInput();
        }

        return redirect()->route('admin.fish-groups.index')->with('success', "已新增總稱「{$group->name}」");
    }

    public function edit(int $id): Response
    {
        $group = FishGroup::findOrFail($id);

        return Inertia::render('Admin/FishGroups/Edit', [
            'group' => ['id' => $group->id, 'name' => $group->name],
            'fish' => $group->fish()->with('displayCaptureRecord')->orderBy('id')->get()
                ->map(fn (Fish $fish) => $this->fishSummary($fish))
                ->values(),
            'suggestions' => $this->suggestions->suggestionsFor($group),
            'excluded' => $this->suggestions->excludedFor($group),
        ]);
    }

    public function update(FishGroupRequest $request, int $id): RedirectResponse
    {
        $group = FishGroup::find($id);
        if (! $group) {
            return $this->groupGone();
        }

        try {
            $group->update(['name' => $request->validated('name')]);
        } catch (UniqueConstraintViolationException) {
            return back()->withErrors(['name' => FishGroup::DUPLICATE_NAME_MESSAGE])->withInput();
        }

        return redirect()->route('admin.fish-groups.index')->with('success', "已改名為「{$group->name}」");
    }

    public function destroy(int $id): RedirectResponse
    {
        $group = FishGroup::withCount('fish')->find($id);
        if (! $group) {
            return $this->groupGone();
        }

        // 外鍵 nullOnDelete 會把底下所有魚（含已軟刪除的）的歸屬清成空值
        $group->delete();

        return redirect()->route('admin.fish-groups.index')
            ->with('success', "已刪除總稱「{$group->name}」，底下 {$group->fish_count} 條魚變成未分組");
    }

    public function fishOptions(Request $request, int $id): JsonResponse
    {
        FishGroup::findOrFail($id);
        $keyword = FishGroup::normalizeName($request->query('q'));
        if ($keyword === '') {
            return response()->json(['data' => [], 'has_more' => false]);
        }

        $matches = Fish::query()
            ->whereRaw('LOWER(name) LIKE ?', ['%'.str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], mb_strtolower($keyword)).'%'])
            ->with(['displayCaptureRecord', 'fishGroup'])
            ->orderBy('id')
            ->limit(self::SEARCH_LIMIT + 1)
            ->get();

        return response()->json([
            'data' => $matches->take(self::SEARCH_LIMIT)
                ->map(fn (Fish $fish) => $this->fishSummary($fish) + ['group_name' => $fish->fishGroup?->name])
                ->values(),
            'has_more' => $matches->count() > self::SEARCH_LIMIT,
        ]);
    }

    public function addFish(Request $request, int $id): RedirectResponse
    {
        if (! FishGroup::whereKey($id)->exists()) {
            return $this->groupGone();
        }

        $fishIds = $request->validate([
            'fish_ids' => ['required', 'array', 'min:1'],
            'fish_ids.*' => ['integer'],
        ], [
            'fish_ids.required' => '請至少選一條魚',
            'fish_ids.min' => '請至少選一條魚',
            'fish_ids.*.integer' => '魚的編號不正確',
        ])['fish_ids'];

        try {
            $missing = $this->assignFishToGroup($id, $fishIds);
        } catch (QueryException $e) {
            // 檢查之後、寫入之前總稱被別人刪除：外鍵擋下寫入，當作總稱已不存在
            if (! str_contains(strtolower($e->getMessage()), 'foreign key')) {
                throw $e;
            }

            return $this->groupGone();
        }

        if ($missing === null) {
            return $this->groupGone();
        }
        if ($missing !== []) {
            return back()->withErrors(['fish_ids' => $this->missingFishMessage($missing)]);
        }

        return redirect()->route('admin.fish-groups.edit', $id)->with('success', '已加入 '.count($fishIds).' 條魚');
    }

    /**
     * 整批在同一個交易：先鎖住總稱、再鎖住被選的魚並檢查，任一條不存在或已刪除就整批不加入。
     *
     * @param  list<int>  $fishIds
     * @return list<int>|null 不存在的魚編號（空陣列＝成功）；總稱已不存在回 null
     */
    private function assignFishToGroup(int $groupId, array $fishIds): ?array
    {
        return DB::transaction(function () use ($groupId, $fishIds) {
            // 鎖住總稱，與另一個正在刪除它的交易互斥
            if (! FishGroup::whereKey($groupId)->lockForUpdate()->exists()) {
                return null;
            }

            $found = Fish::whereIn('id', $fishIds)->lockForUpdate()->pluck('id')->all();
            $missing = array_values(array_diff($fishIds, $found));
            if ($missing === []) {
                DB::table('fish')->whereIn('id', $found)->update(['fish_group_id' => $groupId]);
            }

            return $missing;
        });
    }

    public function removeFish(int $id, int $fishId): RedirectResponse
    {
        $group = FishGroup::find($id);
        if (! $group) {
            return $this->groupGone();
        }

        // 只移出屬於這個總稱的魚，別組的魚不動
        DB::table('fish')->where('id', $fishId)->where('fish_group_id', $group->id)->update(['fish_group_id' => null]);

        $name = Fish::withTrashed()->whereKey($fishId)->value('name') ?? "編號 {$fishId}";

        return redirect()->route('admin.fish-groups.edit', $group->id)->with('success', "已將「{$name}」移出");
    }

    /** @return array{id:int,name:string,image_url:string} */
    private function fishSummary(Fish $fish): array
    {
        return $this->suggestions->fishSummary($fish);
    }

    private function groupGone(): RedirectResponse
    {
        return redirect()->route('admin.fish-groups.index')->with('error', FishGroup::GONE_MESSAGE);
    }

    /** @param list<int> $missingIds */
    private function missingFishMessage(array $missingIds): string
    {
        $names = Fish::withTrashed()->whereIn('id', $missingIds)->pluck('name', 'id');
        $labels = array_map(fn (int $id) => $names[$id] ?? "編號 {$id}", $missingIds);

        return '這幾條魚已不存在，整批都沒有加入：'.implode('、', $labels);
    }
}
