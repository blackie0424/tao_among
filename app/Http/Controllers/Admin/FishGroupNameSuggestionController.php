<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Fish;
use App\Models\FishGroup;
use App\Services\FishGroupNameSuggestionService;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** 總稱列表頁的「建議新增的總稱」：開總稱並放入、略過名字、恢復建議（田調人員以上）。 */
class FishGroupNameSuggestionController extends Controller
{
    /** 略過紀錄的名字上限：跟著魚名欄位（255），不受總稱 50 字限制 */
    private const DISMISS_NAME_MAX_LENGTH = 255;

    public function __construct(private readonly FishGroupNameSuggestionService $suggestions) {}

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:'.FishGroup::NAME_MAX_LENGTH],
            'fish_ids' => ['required', 'array', 'min:1'],
            'fish_ids.*' => ['integer'],
        ], [
            'name.required' => '請輸入總稱名稱',
            'name.max' => '名稱不能超過 '.FishGroup::NAME_MAX_LENGTH.' 個字',
            'fish_ids.required' => '請至少勾一條魚',
            'fish_ids.min' => '請至少勾一條魚',
            'fish_ids.*.integer' => '魚的編號不正確',
        ]);

        $name = FishGroup::normalizeName($data['name']);
        if ($name === '') {
            throw ValidationException::withMessages(['name' => '請輸入總稱名稱']);
        }

        try {
            $result = DB::transaction(fn () => $this->openGroup($name, array_values(array_unique($data['fish_ids']))));
        } catch (UniqueConstraintViolationException) {
            // 檢查通過、寫入前被別人搶先建立同名總稱：交易退回，不留總稱也不動魚
            return $this->duplicateName();
        }

        if ($result === null) {
            return $this->duplicateName();
        }

        $redirect = redirect()->route('admin.fish-groups.index');
        if ($result['added'] > 0) {
            $redirect->with('success', "已新增總稱「{$name}」，放入 {$result['added']} 條魚");
        }
        if ($result['skipped'] !== []) {
            // 幾種跳過原因各一行，畫面照行拆開
            $redirect->withErrors(['skipped' => implode("\n", $result['skipped'])]);
        }

        return $redirect;
    }

    public function dismiss(Request $request): RedirectResponse
    {
        $name = $request->validate([
            'name' => ['required', 'string', 'max:'.self::DISMISS_NAME_MAX_LENGTH],
        ], [
            'name.required' => '請輸入名字',
            'name.max' => '名字不能超過 '.self::DISMISS_NAME_MAX_LENGTH.' 個字',
        ])['name'];

        $key = FishGroup::keyFor($name);
        if ($key === '') {
            throw ValidationException::withMessages(['name' => '請輸入名字']);
        }

        DB::table('fish_group_name_dismissals')->insertOrIgnore(['name_key' => $key, 'created_at' => now()]);

        return redirect()->route('admin.fish-groups.index');
    }

    public function restore(int $id): RedirectResponse
    {
        DB::table('fish_group_name_dismissals')->where('id', $id)->delete();

        return redirect()->route('admin.fish-groups.index');
    }

    /**
     * 同一個交易裡先重名檢查、再依編號由小到大鎖魚，用送出當下的資料逐條重新檢查，
     * 至少一條仍符合才建立總稱並放入。
     *
     * @param  list<int>  $fishIds
     * @return array{added:int,skipped:list<string>}|null 已有同名總稱回 null
     */
    private function openGroup(string $name, array $fishIds): ?array
    {
        $key = FishGroup::keyFor($name);
        if (FishGroup::where('name_key', $key)->exists()) {
            return null;
        }

        sort($fishIds);
        $found = Fish::withTrashed()->whereIn('id', $fishIds)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
        $added = [];
        $inOtherGroup = [];
        $gone = [];
        $renamed = [];

        foreach ($fishIds as $fishId) {
            $fish = $found->get($fishId);
            if (! $fish || $fish->trashed()) {
                $gone[] = $fish?->name ?? "編號 {$fishId}";
            } elseif ($fish->fish_group_id !== null) {
                $inOtherGroup[] = $fish->name;
            } elseif ($this->suggestions->fishHasName($fish, $key)) {
                $added[] = $fish->id;
            } else {
                $renamed[] = $fish->name;
            }
        }

        if ($added !== []) {
            $group = FishGroup::create(['name' => $name]);
            DB::table('fish')->whereIn('id', $added)->update(['fish_group_id' => $group->id]);
        }

        return ['added' => count($added), 'skipped' => array_values(array_filter([
            $inOtherGroup ? '這幾條已經在別的總稱，沒有加入：'.implode('、', $inOtherGroup) : null,
            $gone ? '這幾條魚已不存在，沒有加入：'.implode('、', $gone) : null,
            $renamed ? '這幾條已不符合建議（改名了），沒有加入：'.implode('、', $renamed) : null,
        ]))];
    }

    private function duplicateName(): RedirectResponse
    {
        return redirect()->route('admin.fish-groups.index')
            ->withErrors(['skipped' => FishGroup::DUPLICATE_NAME_MESSAGE]);
    }
}
