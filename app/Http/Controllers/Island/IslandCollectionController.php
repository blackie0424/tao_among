<?php

namespace App\Http\Controllers\Island;

use App\Http\Controllers\Controller;
use App\Http\Middleware\EnsureIslandCharacter;
use App\Models\Fish;
use App\Models\IslandCharacter;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/** #232 魚島圖鑑：把海邊看過的魚收進圖鑑（#247 起不必先寫過）。「從海邊看過」由畫面保證。 */
class IslandCollectionController extends Controller
{
    public function store(Request $request, int $fish): RedirectResponse
    {
        $collected = Fish::findOrFail($fish);
        /** @var IslandCharacter $character */
        $character = $request->attributes->get(EnsureIslandCharacter::ATTRIBUTE);

        $character->collect($collected);

        return back();
    }
}
