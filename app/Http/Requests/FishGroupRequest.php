<?php

namespace App\Http\Requests;

use App\Models\FishGroup;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

/** 總稱建立與改名共用：名稱必填、最多 50 字、不分大小寫不可與其他總稱重複 */
class FishGroupRequest extends FormRequest
{
    public function authorize(): bool
    {
        return in_array($this->user()?->role, ['editor', 'admin'], true);
    }

    protected function prepareForValidation(): void
    {
        $this->redirectIfGroupIsGone();
        $this->merge(['name' => FishGroup::normalizeName($this->input('name'))]);
    }

    /** 改名時總稱已被刪除：不管填了什麼，都導回列表並說明，不先回欄位驗證錯誤 */
    private function redirectIfGroupIsGone(): void
    {
        $id = $this->route('id');
        if ($id !== null && ! FishGroup::whereKey($id)->exists()) {
            throw new HttpResponseException(
                redirect()->route('admin.fish-groups.index')->with('error', FishGroup::GONE_MESSAGE)
            );
        }
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:'.FishGroup::NAME_MAX_LENGTH, $this->uniqueIgnoringCase()],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required' => '請輸入總稱名稱',
            'name.max' => '名稱不能超過 '.FishGroup::NAME_MAX_LENGTH.' 個字',
        ];
    }

    private function uniqueIgnoringCase(): Closure
    {
        // 改名時，自己原本的名字（含只改大小寫）不算重複
        $ownId = $this->route('id');

        return function (string $attribute, mixed $value, Closure $fail) use ($ownId) {
            $taken = FishGroup::where('name_key', FishGroup::keyFor($value))
                ->when($ownId, fn ($query) => $query->where('id', '!=', $ownId))
                ->exists();

            if ($taken) {
                $fail(FishGroup::DUPLICATE_NAME_MESSAGE);
            }
        };
    }
}
