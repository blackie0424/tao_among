<?php

namespace App\Support;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;

/** 登出：網站登出與魚島換角色共用，只有登出後導去哪裡由呼叫的人決定。 */
class SessionLogout
{
    public static function end(Request $request): void
    {
        Auth::logout();

        $request->session()->invalidate();
        $request->session()->regenerateToken();

        // 身分換了，舊身分的歷史頁面（加密過的）不再能還原
        Inertia::clearHistory();
    }
}
