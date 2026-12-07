<?php

namespace App\Http\Requests;

use App\Models\FishGroup;
use Closure;
use Illuminate\Foundation\Http\FormRequest;

/** 總稱建立與改名共用：名稱必填、最多 50 字、不分大小寫不可與其他總稱重複 */
class FishGroupRequest extends FormRequest
{
    public function authorize(): bool
    {
        return in_array($this->user()?->role, ['editor', 'admin'], true);
    }

    protected function prepareForValidation(): void
    {
        $this->merge(['name' => FishGroup::normalizeName($this->input('name'))]);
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
