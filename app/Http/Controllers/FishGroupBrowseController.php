<?php

namespace App\Http\Controllers;

use App\Services\FishGroupBrowseService;
use Inertia\Inertia;
use Inertia\Response;

/** 舊的獨立分組頁，步驟 3 改成轉址到首頁的「依總稱」看法後移除。 */
class FishGroupBrowseController extends Controller
{
    public function index(FishGroupBrowseService $groups): Response
    {
        return Inertia::render('FishGroups/Index', $groups->payload());
    }
}
