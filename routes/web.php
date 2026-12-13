<?php

use App\Http\Controllers\Admin\FishGroupController;
use App\Http\Controllers\Admin\FishGroupNameSuggestionController;
use App\Http\Controllers\Admin\FishGroupSuggestionController;
use App\Http\Controllers\Admin\PlaceController as AdminPlaceController;
use App\Http\Controllers\Admin\TopicController as AdminTopicController;
use App\Http\Controllers\Admin\TopicItemController;
use App\Http\Controllers\AdminHubController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\CaptureRecordController;
use App\Http\Controllers\CaptureSessionController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\FishAudioController;
use App\Http\Controllers\FishController;
use App\Http\Controllers\FishNoteController;
use App\Http\Controllers\FishReportController;
use App\Http\Controllers\FishResponseController;
use App\Http\Controllers\FishTribeNameController;
use App\Http\Controllers\Island\IslandCollectionController;
use App\Http\Controllers\Island\IslandController;
use App\Http\Controllers\Island\IslandNetController;
use App\Http\Controllers\Island\IslandResponseController;
use App\Http\Controllers\LineLoginController;
use App\Http\Controllers\LineUserController;
use App\Http\Controllers\PlaceController;
use App\Http\Controllers\ReferenceController;
use App\Http\Controllers\ReferenceKnowledgeController;
use App\Http\Controllers\TopicController;
use App\Http\Controllers\TribalClassificationController;
use App\Http\Controllers\WorkspaceController;
use App\Http\Middleware\EnsureIslandCharacter;
use Illuminate\Support\Facades\Route;

// =====================================================
// 公開路由（不需登入）
// =====================================================

// 登入相關
Route::get('/login', [AuthController::class, 'create'])->name('login');
Route::post('/login', [AuthController::class, 'store']);
Route::post('/logout', [AuthController::class, 'destroy'])->name('logout');

// LINE Login OAuth
Route::get('/auth/line', [LineLoginController::class, 'redirect'])->name('auth.line');
Route::get('/auth/line/callback', [LineLoginController::class, 'callback'])->name('auth.line.callback');
Route::get('/auth/line/complete', [LineLoginController::class, 'complete'])->name('auth.line.complete');

// 公開瀏覽頁面
// 舊 GET 頁面已移除；同址 POST 仍保留，GET 明確回 404 而非 405。
Route::get('/fish/{id}/tribal-classifications', fn () => abort(404));
Route::get('/fish/{id}/knowledge', fn () => abort(404));

Route::get('/', [FishController::class, 'getFishs']);
Route::get('/fishs', fn (\Illuminate\Http\Request $request) => redirect()->to(
    '/'.($request->getQueryString() ? '?'.$request->getQueryString() : ''),
    301
));
// 舊的獨立分組頁（#325）已改成首頁的「依總稱」看法，舊書籤轉過去（其他參數丟棄）
Route::redirect('/fish-groups', '/?view=fish_groups', 301);
Route::middleware(['auth', 'browse'])->group(function () {
    Route::get('/search', [FishController::class, 'search'])->name('fish.search');
    Route::get('/topics/{slug}', [TopicController::class, 'index'])->name('topics.index');
    Route::get('/topics/{slug}/{itemId}', [TopicController::class, 'show'])->name('topics.show');
});

// 魚島：不用登入的新前端（設計見 docs/design.md）
Route::middleware(EnsureIslandCharacter::class)->group(function () {
    Route::get('/island', [IslandController::class, 'home'])->name('island.home');
    Route::post('/island/location', [IslandController::class, 'updateLocation'])->middleware('throttle:60,1')->name('island.location.update');
    Route::get('/island/tribes/{tribe}', [IslandController::class, 'tribe'])->name('island.tribe');
    Route::get('/island/tribes/{tribe}/spots/{spot}', [IslandController::class, 'spot'])->name('island.spot');
    Route::get('/island/tribes/{tribe}/spots/{spot}/talk', [IslandController::class, 'talk'])->name('island.talk');
    Route::get('/island/tribes/{tribe}/fish/{id}', [IslandResponseController::class, 'show'])->whereNumber('id')->name('island.fish');
    Route::post('/island/tribes/{tribe}/fish/{id}/answers', [IslandResponseController::class, 'store'])->middleware('throttle:island-response')->whereNumber('id')->name('island.fish.answers.store');
    Route::get('/island/tribes/{tribe}/fish/{id}/family', [IslandController::class, 'family'])->middleware('throttle:island-response')->whereNumber('id')->name('island.family');
    Route::post('/island/collection/{fish}', [IslandCollectionController::class, 'store'])->middleware('throttle:island-response')->whereNumber('fish')->name('island.collection.store');
    Route::post('/island/net/{fish}', [IslandNetController::class, 'store'])->middleware('throttle:island-response')->whereNumber('fish')->name('island.net.store');
    Route::delete('/island/net/{fish}', [IslandNetController::class, 'destroy'])->middleware('throttle:island-response')->whereNumber('fish')->name('island.net.destroy');
});
Route::get('/island/character', [IslandController::class, 'character'])->name('island.character');
Route::post('/island/character', [IslandController::class, 'storeCharacter'])->middleware('throttle:island-character')->name('island.character.store');
Route::post('/island/character/leave', [IslandController::class, 'leaveCharacter'])->name('island.character.leave');

// =====================================================
// 需要登入的路由
// =====================================================
Route::middleware(['auth', 'browse'])->group(function () {

    // -------------------------------------------------
    // 唯讀（viewer 可瀏覽）
    // -------------------------------------------------
    Route::get('/fish/{id}/capture-records', [CaptureRecordController::class, 'index'])->name('fish.capture-records');
    Route::get('/fish/{id}/knowledge-list', [FishNoteController::class, 'knowledgeList'])->name('fish.knowledge-list');

    // -------------------------------------------------
    // 田調人員以上（editor/admin）才可存取的寫入路由
    // -------------------------------------------------
    Route::middleware(['editor'])->group(function () {

        // 田調工作區
        Route::get('/workspace', [WorkspaceController::class, 'index'])->name('workspace');
        Route::get('/capture-sessions', [CaptureSessionController::class, 'index'])->name('capture-sessions.index');
        Route::get('/capture-sessions/create', [CaptureSessionController::class, 'create'])->name('capture-sessions.create');
        Route::post('/capture-sessions', [CaptureSessionController::class, 'store'])->name('capture-sessions.store');
        Route::get('/capture-sessions/{session}/edit', [CaptureSessionController::class, 'edit'])->name('capture-sessions.edit');
        Route::put('/capture-sessions/{session}', [CaptureSessionController::class, 'update'])->name('capture-sessions.update');
        Route::delete('/capture-sessions/{session}', [CaptureSessionController::class, 'destroy'])->name('capture-sessions.destroy');
        Route::post('/places', [PlaceController::class, 'store'])->name('places.store');
        Route::get('/places/suggest', [PlaceController::class, 'suggest'])->name('places.suggest');

        // 魚類總稱管理
        Route::get('/admin/fish-groups', [FishGroupController::class, 'index'])->name('admin.fish-groups.index');
        Route::post('/admin/fish-groups', [FishGroupController::class, 'store'])->name('admin.fish-groups.store');
        Route::get('/admin/fish-groups/{id}/edit', [FishGroupController::class, 'edit'])->whereNumber('id')->name('admin.fish-groups.edit');
        Route::put('/admin/fish-groups/{id}', [FishGroupController::class, 'update'])->whereNumber('id')->name('admin.fish-groups.update');
        Route::delete('/admin/fish-groups/{id}', [FishGroupController::class, 'destroy'])->whereNumber('id')->name('admin.fish-groups.destroy');
        Route::get('/admin/fish-groups/{id}/fish-options', [FishGroupController::class, 'fishOptions'])->whereNumber('id')->name('admin.fish-groups.fish-options');
        Route::post('/admin/fish-groups/{id}/fish', [FishGroupController::class, 'addFish'])->whereNumber('id')->name('admin.fish-groups.fish.store');
        Route::delete('/admin/fish-groups/{id}/fish/{fishId}', [FishGroupController::class, 'removeFish'])->whereNumber(['id', 'fishId'])->name('admin.fish-groups.fish.destroy');
        Route::post('/admin/fish-groups/{id}/suggestions', [FishGroupSuggestionController::class, 'accept'])->whereNumber('id')->name('admin.fish-groups.suggestions.store');
        Route::post('/admin/fish-groups/{id}/exclusions', [FishGroupSuggestionController::class, 'exclude'])->whereNumber('id')->name('admin.fish-groups.exclusions.store');
        Route::delete('/admin/fish-groups/{id}/exclusions/{fishId}', [FishGroupSuggestionController::class, 'restore'])->whereNumber(['id', 'fishId'])->name('admin.fish-groups.exclusions.destroy');
        Route::post('/admin/fish-groups/name-suggestions', [FishGroupNameSuggestionController::class, 'store'])->name('admin.fish-groups.name-suggestions.store');
        Route::post('/admin/fish-groups/name-suggestion-dismissals', [FishGroupNameSuggestionController::class, 'dismiss'])->name('admin.fish-groups.name-suggestion-dismissals.store');
        Route::delete('/admin/fish-groups/name-suggestion-dismissals/{id}', [FishGroupNameSuggestionController::class, 'restore'])->whereNumber('id')->name('admin.fish-groups.name-suggestion-dismissals.destroy');

        // 魚類基本管理
        // 注意：/fish/batch-create 必須在 /fish/{id} 之前定義
        Route::get('/fish/batch-create', [FishController::class, 'batchCreate'])->name('fish.batch-create');
        Route::post('/fish/batch-create', [FishController::class, 'batchStore'])->name('fish.batch-create.store');
        Route::get('/fish/{id}/edit', [FishController::class, 'edit'])->name('fish.edit');
        Route::put('/fish/{id}/name', [FishController::class, 'updateName'])->name('fish.updateName');
        Route::get('/fish/{id}/tribe-names', [FishTribeNameController::class, 'edit'])->whereNumber('id')->name('fish.tribe-names.edit');
        Route::post('/fish/{id}/tribe-names', [FishTribeNameController::class, 'store'])->whereNumber('id')->name('fish.tribe-names.store');
        Route::post('/fish/{id}/tribe-names/main-name', [FishTribeNameController::class, 'storeMainName'])->whereNumber('id')->name('fish.tribe-names.main-name');
        Route::post('/fish/{id}/tribe-names/remove-legacy', [FishTribeNameController::class, 'removeLegacy'])->whereNumber('id')->name('fish.tribe-names.remove-legacy');
        Route::post('/fish/{id}/tribe-names/classify', [FishTribeNameController::class, 'classify'])->whereNumber('id')->name('fish.tribe-names.classify');
        Route::get('/fish/{id}/tribe-names/backups/{backupId}/preview', [FishTribeNameController::class, 'restorePreview'])->whereNumber(['id', 'backupId'])->name('fish.tribe-names.restore-preview');
        Route::post('/fish/{id}/tribe-names/backups/{backupId}/restore', [FishTribeNameController::class, 'restore'])->whereNumber(['id', 'backupId'])->name('fish.tribe-names.restore');
        Route::put('/fish/{id}/tribe-names/{nameId}', [FishTribeNameController::class, 'update'])->whereNumber(['id', 'nameId'])->name('fish.tribe-names.update');
        Route::delete('/fish/{id}/tribe-names/{nameId}', [FishTribeNameController::class, 'destroy'])->whereNumber(['id', 'nameId'])->name('fish.tribe-names.destroy');
        Route::delete('/fish/{id}', [FishController::class, 'destroy'])->name('fish.destroy');
        Route::get('/fish/{id}/merge', [FishController::class, 'showMergePage'])->name('fish.merge.page');
        Route::put('/fish/{id}/display-image', [FishController::class, 'updateDisplayImage'])->name('fish.display-image.update');

        // 捕獲紀錄（寫入）
        Route::get('/fish/{id}/capture-records/create', [CaptureRecordController::class, 'create'])->name('fish.capture-records.create');
        Route::get('/fish/{id}/capture-records/batch-create', [CaptureRecordController::class, 'batchCreate'])->name('fish.capture-records.batch-create');
        Route::post('/fish/{id}/capture-records', [CaptureRecordController::class, 'store'])->name('fish.capture-records.store');
        Route::get('/fish/{id}/capture-records/{record_id}/edit', [CaptureRecordController::class, 'edit'])->name('fish.capture-records.edit');
        Route::put('/fish/{id}/capture-records/{record_id}', [CaptureRecordController::class, 'update'])->name('fish.capture-records.update');
        Route::delete('/fish/{id}/capture-records/{record_id}', [CaptureRecordController::class, 'destroy'])->name('fish.capture-records.destroy');

        // 地方知識（寫入）
        Route::get('/fish/{id}/tribal-classifications/create', [TribalClassificationController::class, 'createPage'])->name('fish.tribal-classifications.create');
        Route::post('/fish/{id}/tribal-classifications', [TribalClassificationController::class, 'storePage'])->name('fish.tribal-classifications.store');

        // 進階知識（寫入）
        Route::get('/fish/{id}/knowledge/create', [FishNoteController::class, 'create'])->name('fish.knowledge.create');
        Route::post('/fish/{id}/knowledge', [FishNoteController::class, 'storeKnowledge'])->name('fish.knowledge.store');
        Route::get('/fish/{id}/knowledge/{note}/edit', [FishNoteController::class, 'editKnowledge'])->name('fish.knowledge.edit');
        Route::put('/fish/{id}/knowledge/{note}', [FishNoteController::class, 'updateKnowledge'])->name('fish.knowledge.update');
        Route::delete('/fish/{id}/knowledge/{note}', [FishNoteController::class, 'destroyKnowledge'])->name('fish.knowledge.destroy');

        // 文獻知識
        Route::get('/fish/{id}/reference-knowledge', [ReferenceKnowledgeController::class, 'index'])->name('fish.reference-knowledge.index');
        Route::get('/fish/{id}/reference-knowledge/create', [ReferenceKnowledgeController::class, 'create'])->name('fish.reference-knowledge.create');
        Route::post('/fish/{id}/reference-knowledge', [ReferenceKnowledgeController::class, 'store'])->name('fish.reference-knowledge.store');
        Route::get('/fish/{id}/reference-knowledge/{knowledge}/edit', [ReferenceKnowledgeController::class, 'edit'])->name('fish.reference-knowledge.edit');
        Route::put('/fish/{id}/reference-knowledge/{knowledge}', [ReferenceKnowledgeController::class, 'update'])->name('fish.reference-knowledge.update');
        Route::delete('/fish/{id}/reference-knowledge/{knowledge}', [ReferenceKnowledgeController::class, 'destroy'])->name('fish.reference-knowledge.destroy');

        // 發音（讀取與寫入）
        Route::get('/fish/{id}/audio-list', [FishAudioController::class, 'audioList'])->name('fish.audio-list');
        Route::get('/fish/{id}/audio/create', [FishAudioController::class, 'create'])->name('fish.audio.create');
        Route::get('/fish/{id}/audio/{audio}/edit', [FishAudioController::class, 'editAudio'])->name('fish.audio.edit');
        Route::put('/fish/{id}/audio/{audio}', [FishAudioController::class, 'updateAudio'])->name('fish.audio.update');
        Route::put('/fish/{id}/audio/{audio}/name', [FishAudioController::class, 'assignName'])->name('fish.audio.assign-name');
        Route::put('/fish/{id}/audio/{audio}/set-base', [FishAudioController::class, 'updateAudioFilename'])->name('fish.audio.set-base');
        Route::delete('/fish/{id}/audio/{audio}', [FishAudioController::class, 'destroyAudio'])->name('fish.audio.destroy');
    });

    // -------------------------------------------------
    // LINE 使用者管理（僅 admin 可存取）
    // -------------------------------------------------
    Route::middleware(['admin'])->group(function () {
        Route::get('/admin', [AdminHubController::class, 'index'])->name('admin.hub');
        Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');
        Route::get('/fish-report', [FishReportController::class, 'index'])->name('fish-report');
        Route::get('/line-users', [LineUserController::class, 'index'])->name('line-users.index');
        Route::put('/line-users/{lineUser}/role', [LineUserController::class, 'updateRole'])->name('line-users.update-role');
        Route::get('/admin/references', [ReferenceController::class, 'index'])->name('admin.references.index');
        Route::get('/admin/references/create', [ReferenceController::class, 'create'])->name('admin.references.create');
        Route::post('/admin/references', [ReferenceController::class, 'store'])->name('admin.references.store');
        Route::get('/admin/references/{reference}/edit', [ReferenceController::class, 'edit'])->name('admin.references.edit');
        Route::put('/admin/references/{reference}', [ReferenceController::class, 'update'])->name('admin.references.update');
        Route::get('/admin/places', [AdminPlaceController::class, 'index'])->name('admin.places.index');
        Route::get('/admin/places/create', [AdminPlaceController::class, 'create'])->name('admin.places.create');
        Route::post('/admin/places', [AdminPlaceController::class, 'store'])->name('admin.places.store');
        Route::get('/admin/places/{place}/edit', [AdminPlaceController::class, 'edit'])->name('admin.places.edit');
        Route::put('/admin/places/{place}', [AdminPlaceController::class, 'update'])->name('admin.places.update');
        Route::post('/admin/places/{place}/confirm', [AdminPlaceController::class, 'confirm'])->name('admin.places.confirm');
        Route::post('/admin/places/{place}/merge', [AdminPlaceController::class, 'merge'])->name('admin.places.merge');
        Route::delete('/admin/places/{place}', [AdminPlaceController::class, 'destroy'])->name('admin.places.destroy');

        // 主題導覽分類管理
        Route::get('/admin/topics', [AdminTopicController::class, 'index'])->name('admin.topics.index');
        Route::get('/admin/topics/{topic}/edit', [AdminTopicController::class, 'edit'])->name('admin.topics.edit');
        Route::put('/admin/topics/{topic}', [AdminTopicController::class, 'update'])->name('admin.topics.update');
        Route::patch('/admin/topics/{topic}/toggle-published', [AdminTopicController::class, 'togglePublished'])->name('admin.topics.toggle-published');
        Route::patch('/admin/topics/{topic}/move-up', [AdminTopicController::class, 'moveUp'])->name('admin.topics.move-up');
        Route::patch('/admin/topics/{topic}/move-down', [AdminTopicController::class, 'moveDown'])->name('admin.topics.move-down');

        // 主題導覽項目管理
        Route::get('/admin/topic-items', [TopicItemController::class, 'index'])->name('admin.topic-items.index');
        Route::get('/admin/topic-items/create', [TopicItemController::class, 'create'])->name('admin.topic-items.create');
        Route::post('/admin/topic-items', [TopicItemController::class, 'store'])->name('admin.topic-items.store');
        Route::get('/admin/topic-items/{topicItem}/edit', [TopicItemController::class, 'edit'])->name('admin.topic-items.edit');
        Route::put('/admin/topic-items/{topicItem}', [TopicItemController::class, 'update'])->name('admin.topic-items.update');
        Route::delete('/admin/topic-items/{topicItem}', [TopicItemController::class, 'destroy'])->name('admin.topic-items.destroy');
        Route::patch('/admin/topic-items/{topicItem}/toggle-published', [TopicItemController::class, 'togglePublished'])->name('admin.topic-items.toggle-published');
        Route::patch('/admin/topic-items/{topicItem}/move-up', [TopicItemController::class, 'moveUp'])->name('admin.topic-items.move-up');
        Route::patch('/admin/topic-items/{topicItem}/move-down', [TopicItemController::class, 'moveDown'])->name('admin.topic-items.move-down');
    });
});

// 魚類詳細頁需放在最後，避免與 /fish/create 等路由衝突
Route::get('/fish/{id}', [FishController::class, 'getFish'])->middleware(['auth', 'browse']);
Route::post('/fish/{id}/responses', [FishResponseController::class, 'store'])->middleware(['auth', 'browse'])->name('fish.responses.store');
Route::post('/fish/{id}/responses/recording-url', [FishResponseController::class, 'recordingUploadUrl'])->middleware(['auth', 'browse', 'throttle:10,1'])->whereNumber('id')->name('fish.responses.recording-url');
Route::delete('/fish/{id}/responses/recording', [FishResponseController::class, 'destroyRecording'])->middleware(['auth', 'browse'])->whereNumber('id')->name('fish.responses.recording.destroy');
