<?php

namespace App\Http\Controllers;

use App\Models\Fish;
use App\Services\FishTribeNameService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class FishTribeNameController extends Controller
{
    public function __construct(private readonly FishTribeNameService $service) {}

    public function edit(int $id): Response
    {
        $fish = Fish::findOrFail($id);
        $names = $fish->tribeNames()->orderBy('id')->get(['id', 'tribe', 'name'])->groupBy('tribe');

        return Inertia::render('Fish/TribeNames', [
            'fish' => ['id' => $fish->id, 'name' => $fish->name],
            'tribes' => collect(config('fish_options.tribes'))
                ->mapWithKeys(fn (string $tribe) => [$tribe => ($names[$tribe] ?? collect())->values()->map->only(['id', 'name'])->all()])
                ->all(),
            'canUseMainName' => $this->service->canUseMainName($fish),
        ]);
    }

    public function store(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate(['tribe' => 'required|string', 'name' => 'present|nullable|string']);
        $this->service->add($id, $data['tribe'], (string) $data['name']);

        return back()->with('success', '已新增部落名稱');
    }

    public function storeMainName(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate(['tribe' => 'required|string']);
        $this->service->useMainName($id, $data['tribe']);

        return back()->with('success', '已用主要名稱新增');
    }

    public function update(Request $request, int $id, int $nameId): RedirectResponse
    {
        $data = $request->validate(['name' => 'present|nullable|string', 'current_name' => 'required|string']);
        $this->service->rename($id, $nameId, $data['current_name'], (string) $data['name']);

        return back()->with('success', '已更新部落名稱');
    }

    public function destroy(Request $request, int $id, int $nameId): RedirectResponse
    {
        $data = $request->validate(['current_name' => 'required|string']);
        $this->service->delete($id, $nameId, $data['current_name']);

        return back()->with('success', '已刪除部落名稱');
    }
}
