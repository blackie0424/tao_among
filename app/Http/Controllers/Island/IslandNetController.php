<?php

namespace App\Http\Controllers\Island;

use App\Http\Controllers\Controller;
use App\Http\Middleware\EnsureIslandCharacter;
use App\Models\Fish;
use App\Models\IslandCharacter;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** #243 魚島網袋：放進釣起的魚、放回海裡。「從海邊釣到」由畫面保證，伺服器只把關容量。 */
class IslandNetController extends Controller
{
    private const FULL_MESSAGE = '網袋滿了，先回部落問問看';

    private const GONE_MESSAGE = '這條魚已經不在了';

    /** 放進網袋：軟刪除的魚與滿了都是驗證錯誤（畫面當成明確拒收），不存在的編號是 404 */
    public function store(Request $request, int $fish): RedirectResponse
    {
        $netted = Fish::withTrashed()->findOrFail($fish);
        if ($netted->trashed()) {
            throw ValidationException::withMessages(['fish' => self::GONE_MESSAGE]);
        }
        if (! $this->characterOf($request)->putInNet($netted)) {
            throw ValidationException::withMessages(['fish' => self::FULL_MESSAGE]);
        }

        return back();
    }

    /** 放回海裡：不在網袋時不做事 */
    public function destroy(Request $request, int $fish): RedirectResponse
    {
        $this->characterOf($request)->netFish()->where('fish_id', $fish)->delete();

        return back();
    }

    private function characterOf(Request $request): IslandCharacter
    {
        return $request->attributes->get(EnsureIslandCharacter::ATTRIBUTE);
    }
}
