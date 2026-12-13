<?php

namespace App\Http\Controllers;

use App\Contracts\FishServiceInterface;
use App\Contracts\LineMessagingClientInterface;
use App\Contracts\LineUserServiceInterface;
use App\Contracts\StorageServiceInterface;
use App\Models\Fish;
use App\Models\User;
use App\Services\CaptureRecordBatchService;
use App\Services\FishAudioRecordingService;
use App\Services\FishNameSplitter;
use App\Services\FishNoteService;
use App\Services\Line\LineAudioFlowState;
use App\Services\Line\LineCreateFishReplyBuilder;
use App\Services\Line\LineFishKnowledgeMessageBuilder;
use App\Services\Line\LineFishMessageBuilder;
use App\Services\Line\LineMenuMessageBuilder;
use App\Services\LineBatchCapture\State\Image\LineImageSet;
use App\Services\LineBatchCaptureFlowService;
use App\Services\LineBatchCaptureMessageBuilder;
use App\Services\LineCreateFish\LineCreateFishFormFlowService;
use App\Services\LocationVisibilityService;
use App\Services\UploadService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use LINE\Parser\EventRequestParser;
use LINE\Parser\Exception\InvalidSignatureException;
use LINE\Webhook\Model\AudioMessageContent;
use LINE\Webhook\Model\FollowEvent;
use LINE\Webhook\Model\ImageMessageContent;
use LINE\Webhook\Model\MessageEvent;
use LINE\Webhook\Model\PostbackEvent;
use LINE\Webhook\Model\TextMessageContent;

class LineBotController extends Controller
{
    /** LINE 快速回覆按鈕文字上限 */
    private const LINE_QUICK_REPLY_LABEL_LIMIT = 20;

    protected LineMessagingClientInterface $lineMessagingClient;

    protected $apiFishController;

    protected $uploadService;

    protected $storageService;

    protected LineUserServiceInterface $lineUserService;

    protected FishServiceInterface $fishService;

    protected LineBatchCaptureFlowService $lineBatchCaptureFlowService;

    protected LineCreateFishFormFlowService $lineCreateFishFormFlowService;

    protected LineFishMessageBuilder $lineFishMessageBuilder;

    protected LineFishKnowledgeMessageBuilder $lineFishKnowledgeMessageBuilder;

    protected LineMenuMessageBuilder $lineMenuMessageBuilder;

    protected FishNoteService $fishNoteService;

    protected LineCreateFishReplyBuilder $createFishReplyBuilder;

    protected LocationVisibilityService $locationVisibilityService;

    public function __construct(
        LineMessagingClientInterface $lineMessagingClient,
        ApiFishController $apiFishController,
        UploadService $uploadService,
        StorageServiceInterface $storageService,
        LineUserServiceInterface $lineUserService,
        FishServiceInterface $fishService,
        ?LineBatchCaptureFlowService $lineBatchCaptureFlowService = null,
        ?LineFishMessageBuilder $lineFishMessageBuilder = null,
        ?LineMenuMessageBuilder $lineMenuMessageBuilder = null,
        ?LineFishKnowledgeMessageBuilder $lineFishKnowledgeMessageBuilder = null,
        ?FishNoteService $fishNoteService = null,
        ?LineCreateFishReplyBuilder $createFishReplyBuilder = null,
        ?LocationVisibilityService $locationVisibilityService = null
    ) {
        $this->lineMessagingClient = $lineMessagingClient;
        $this->apiFishController = $apiFishController;
        $this->uploadService = $uploadService;
        $this->storageService = $storageService;
        $this->lineUserService = $lineUserService;
        $this->fishService = $fishService;
        $this->lineFishMessageBuilder = $lineFishMessageBuilder ?? app(LineFishMessageBuilder::class);
        $this->lineFishKnowledgeMessageBuilder = $lineFishKnowledgeMessageBuilder ?? app(LineFishKnowledgeMessageBuilder::class);
        $this->lineMenuMessageBuilder = $lineMenuMessageBuilder ?? app(LineMenuMessageBuilder::class);
        $this->fishNoteService = $fishNoteService ?? app(FishNoteService::class);
        $this->createFishReplyBuilder = $createFishReplyBuilder ?? app(LineCreateFishReplyBuilder::class);
        $this->locationVisibilityService = $locationVisibilityService ?? app(LocationVisibilityService::class);
        $this->lineBatchCaptureFlowService = $lineBatchCaptureFlowService
            ?? new LineBatchCaptureFlowService(
                $lineMessagingClient,
                app(CaptureRecordBatchService::class),
                app(LineBatchCaptureMessageBuilder::class)
            );
        $this->lineCreateFishFormFlowService = new LineCreateFishFormFlowService(
            $lineMessagingClient,
            app(CaptureRecordBatchService::class),
            app(LineBatchCaptureMessageBuilder::class)
        );
    }

    /**
     * LINE Webhook 端點
     */
    public function webhook(Request $request): JsonResponse
    {
        try {
            // 取得請求內容
            $body = $request->getContent();
            $signature = $request->header('X-Line-Signature');

            if (! $signature) {
                Log::warning('LINE Webhook: Missing signature');

                return response()->json(['error' => 'Missing signature'], 400);
            }

            // 驗證簽章
            if (! $this->lineMessagingClient->validateSignature($body, $signature)) {
                Log::warning('LINE Webhook: Invalid signature');

                return response()->json(['error' => 'Invalid signature'], 400);
            }

            // 解析事件（使用靜態方法，參數順序：body, channelSecret, signature）
            $channelSecret = config('line.channel_secret');
            $events = EventRequestParser::parseEventRequest($body, $channelSecret, $signature);

            // 處理每個事件
            foreach ($events->getEvents() as $event) {
                if ($event instanceof FollowEvent) {
                    $this->handleFollowEvent($event);
                } elseif ($event instanceof MessageEvent) {
                    $message = $event->getMessage();

                    if ($message instanceof TextMessageContent) {
                        $this->handleTextMessage($event, $event->getReplyToken());
                    } elseif ($message instanceof AudioMessageContent) {
                        $this->handleAudioMessage($event, $event->getReplyToken());
                    } elseif ($message instanceof ImageMessageContent) {
                        $this->handleImageMessage($event, $event->getReplyToken());
                    }
                } elseif ($event instanceof PostbackEvent) {
                    $this->handlePostback($event, $event->getReplyToken());
                }
            }

            return response()->json(['status' => 'ok']);

        } catch (InvalidSignatureException $e) {
            Log::error('LINE Webhook: Invalid signature exception', [
                'error' => $e->getMessage(),
            ]);

            return response()->json(['error' => 'Invalid signature'], 400);

        } catch (\Exception $e) {
            Log::error('LINE Webhook: Unexpected error', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
            ]);

            return response()->json(['error' => 'Internal server error'], 500);
        }
    }

    /**
     * 處理加好友事件，自動收集使用者資料
     */
    protected function handleFollowEvent(FollowEvent $event): void
    {
        $userId = $event->getSource()->getUserId();
        $user = $this->upsertLineUserByProfile($userId);

        if (! $user) {
            return;
        }

        $text = $user->role === 'guest'
            ? "👋 歡迎加入 among no tao！\n\n你的帳號已建立，但尚未開通瀏覽權限，請聯繫管理者開通後再使用魚類資料功能。"
            : "👋 歡迎回來！\n\n你可以使用圖文選單或輸入魚名開始瀏覽。";

        $this->lineMessagingClient->replyMessage($event->getReplyToken(), [
            new \LINE\Clients\MessagingApi\Model\TextMessage([
                'type' => 'text',
                'text' => $text,
            ]),
        ]);
    }

    /**
     * 呼叫 LINE Profile API 取得使用者資料並 upsert 至資料庫
     */
    protected function upsertLineUserByProfile(string $userId): ?User
    {
        try {
            $profile = $this->lineMessagingClient->getUserProfile($userId);

            return $this->lineUserService->upsert(
                $userId,
                $profile['displayName'] ?? $userId,
                $profile['pictureUrl'] ?? null
            );
        } catch (\Exception $e) {
            Log::warning('LineBotController: failed to upsert line user', [
                'userId' => $userId,
                'error' => $e->getMessage(),
            ]);

            return null;
        }
    }

    /**
     * 處理文字訊息
     */
    protected function handleTextMessage(MessageEvent $event, string $replyToken): void
    {
        $message = $event->getMessage();
        $text = trim($message->getText());
        $userId = $event->getSource()->getUserId();

        // 補漏網之魚：確保使用者有被記錄
        $this->upsertLineUserByProfile($userId);

        $role = $this->lineUserService->getRole($userId);
        // 編輯流程與影音顯示權限需分開判斷，避免日後規則分歧時互相放寬
        $isEditor = in_array($role, ['editor', 'admin'], true);
        $canAccessAudio = User::roleCanAccessAudio($role);
        $canBrowse = $role !== 'guest';

        // 空白訊息，回傳使用說明
        if (empty($text)) {
            $this->lineMessagingClient->replyMessage($replyToken, [
                $this->lineMenuMessageBuilder->buildHelpMessage(),
            ]);

            return;
        }

        // 檢查新增魚類流程狀態
        $createFishState = Cache::get("line_user_{$userId}_create_fish_state");

        if ($createFishState === 'waiting_image') {
            // 正在等待圖片，文字訊息應被忽略並提示
            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '📷 請傳送魚類圖片（最多 5 張），或點選下方取消放棄新增。',
                    'quickReply' => [
                        'items' => [
                            [
                                'type' => 'action',
                                'action' => [
                                    'type' => 'postback',
                                    'label' => '❌ 取消',
                                    'data' => 'action=cancel_create_fish',
                                    'displayText' => '取消新增',
                                ],
                            ],
                        ],
                    ],
                ]),
            ]);

            return;
        }

        if ($createFishState === 'waiting_more_images') {
            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '📷 正在接收圖片，請稍候...',
                ]),
            ]);

            return;
        }

        if ($createFishState === 'waiting_name_choice') {
            $images = Cache::get("line_user_{$userId}_create_fish_images", []);
            $this->replyNameChoiceMessage($replyToken, count($images));

            return;
        }

        if ($createFishState === 'waiting_custom_name') {
            $images = Cache::get("line_user_{$userId}_create_fish_images", []);
            $fish = $this->fishService->createFishWithImages($text, $images);
            $this->clearAllCreateFishCache($userId);
            $this->lineCreateFishFormFlowService->startFormSession($userId, $replyToken, $fish->id, $images);

            return;
        }

        if ($this->lineCreateFishFormFlowService->hasActiveState($userId)) {
            $this->lineCreateFishFormFlowService->handleTextMessage($userId, $text, $replyToken);

            return;
        }

        if ($this->lineBatchCaptureFlowService->hasActiveState($userId) && ! $isEditor) {
            $this->lineBatchCaptureFlowService->handleUnauthorizedAccess($userId, $replyToken);

            return;
        }

        if ($this->lineBatchCaptureFlowService->handleTextMessage($userId, $text, $replyToken)) {
            return;
        }

        if (Cache::get($this->knowledgeStateKey($userId)) === 'waiting_note_input') {
            $this->handleKnowledgeNoteInput($userId, $text, $replyToken);

            return;
        }

        // 檢查是否正在修改名稱
        $renamingFishId = Cache::get("line_user_{$userId}_renaming_fish");
        if ($renamingFishId) {
            $this->handleRenameFish($userId, $renamingFishId, $text, $replyToken);

            return;
        }

        if (! $canBrowse) {
            $this->replyBrowsePermissionDenied($replyToken);

            return;
        }

        // 檢查是否為「隨機命名」關鍵字
        if (in_array(strtolower($text), ['隨機命名', 'random', '隨機'])) {
            $this->handleRandomUnknownFish($replyToken, $canAccessAudio);

            return;
        }

        // 搜尋魚類
        $this->searchFish($text, $replyToken, $canAccessAudio);
    }

    /**
     * 搜尋魚類並回應
     */
    protected function searchFish(string $keyword, string $replyToken, bool $canAccessAudio = false): void
    {
        try {
            // 建立搜尋請求
            $searchRequest = Request::create('/api/fishs/search', 'GET', [
                'q' => $keyword,
            ]);

            // 呼叫現有的搜尋 API
            $response = $this->apiFishController->search($searchRequest);
            $data = $response->getData(true);

            // 取得搜尋結果
            $fishes = $data['data'] ?? [];

            // 建立回應訊息
            $messages = $this->lineFishMessageBuilder->buildFishListMessage($fishes, $canAccessAudio);

            // 回覆訊息
            $this->lineMessagingClient->replyMessage($replyToken, $messages);

        } catch (\Exception $e) {
            Log::error('LINE Bot search fish failed', [
                'keyword' => $keyword,
                'error' => $e->getMessage(),
            ]);

            // 回覆錯誤訊息
            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '查詢時發生錯誤，請稍後再試。',
                ]),
            ]);
        }
    }

    /**
     * 處理圖片訊息（新增魚類流程，支援批次上傳）
     */
    protected function handleImageMessage(MessageEvent $event, string $replyToken): void
    {
        $userId = $event->getSource()->getUserId();
        $isEditor = in_array($this->lineUserService->getRole($userId), ['editor', 'admin'], true);

        if ($this->lineBatchCaptureFlowService->hasActiveState($userId) && ! $isEditor) {
            $this->lineBatchCaptureFlowService->handleUnauthorizedAccess($userId, $replyToken);

            return;
        }

        $imageSet = $this->extractImageSet($event);

        if ($this->lineBatchCaptureFlowService->handleImageMessage($userId, $replyToken, $event->getMessage()->getId(), $imageSet)) {
            return;
        }

        $state = Cache::get("line_user_{$userId}_create_fish_state");

        // 只有在 waiting_image 或 waiting_more_images 狀態才接受圖片
        if ($state !== 'waiting_image' && $state !== 'waiting_more_images') {
            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '目前不在圖片上傳流程中。如要新增魚類，請點選圖文選單「新增魚類 ➕」；如要批次新增捕獲紀錄，請先從魚卡點擊按鈕。',
                ]),
            ]);

            return;
        }

        $maxImages = config('fish_options.batch_upload.max_files_mobile', 5);

        try {
            // 下載圖片
            $messageId = $event->getMessage()->getId();
            $imageBlob = $this->lineMessagingClient->getMessageContent($messageId);

            // 上傳到 S3（使用 LineUploadService，與音訊上傳一致）
            $lineUploadService = app(\App\Services\LineUploadService::class);
            $filename = $lineUploadService->uploadLineImage($imageBlob);

            if (! $filename) {
                throw new \Exception('Failed to upload image');
            }

            // imageSet：多圖一次傳送，追蹤直到全部到齊後自動完成
            if ($imageSet !== null) {
                $this->handleCreateFishImageSet($userId, $replyToken, $filename, $imageSet, $maxImages);

                return;
            }

            // 單張圖片（非 ImageSet）：直接自動完成，進入名稱選擇
            Cache::put("line_user_{$userId}_create_fish_images", [$filename], now()->addMinutes(15));
            Cache::put("line_user_{$userId}_create_fish_state", 'waiting_name_choice', now()->addMinutes(10));
            $this->replyNameChoiceMessage($replyToken, 1);

        } catch (\Exception $e) {
            Log::error('LINE Bot handle image message failed', [
                'userId' => $userId,
                'error' => $e->getMessage(),
            ]);

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '❌ 圖片處理失敗，請稍後再試',
                ]),
            ]);
        }
    }

    private function extractImageSet(MessageEvent $event): ?LineImageSet
    {
        $message = $event->getMessage();
        if (! ($message instanceof ImageMessageContent)) {
            return null;
        }

        $sdkSet = $message->getImageSet();
        if ($sdkSet === null || ! $sdkSet->getTotal()) {
            return null;
        }

        return new LineImageSet($sdkSet->getId(), $sdkSet->getIndex(), $sdkSet->getTotal());
    }

    private function handleCreateFishImageSet(
        string $userId,
        string $replyToken,
        string $filename,
        LineImageSet $imageSet,
        int $maxImages,
    ): void {
        $cacheData = Cache::get("line_user_{$userId}_create_fish_indexed_images");
        $indexed = ($cacheData !== null && $cacheData['set_id'] === $imageSet->id())
            ? $cacheData['indexed']
            : [];

        $indexed[$imageSet->index()] = $filename;
        $existing = Cache::get("line_user_{$userId}_create_fish_images", []);
        $received = count($indexed);

        if ($received >= $imageSet->total() || count($existing) + $received >= $maxImages) {
            ksort($indexed);
            $all = array_merge($existing, array_values($indexed));
            $all = array_slice($all, 0, $maxImages);

            Cache::put("line_user_{$userId}_create_fish_images", $all, now()->addMinutes(15));
            Cache::forget("line_user_{$userId}_create_fish_indexed_images");
            Cache::put("line_user_{$userId}_create_fish_state", 'waiting_name_choice', now()->addMinutes(10));

            $this->replyNameChoiceMessage($replyToken, count($all));
        } else {
            Cache::put("line_user_{$userId}_create_fish_indexed_images", [
                'set_id' => $imageSet->id(),
                'indexed' => $indexed,
                'total' => $imageSet->total(),
            ], now()->addMinutes(15));
            Cache::put("line_user_{$userId}_create_fish_state", 'waiting_more_images', now()->addMinutes(15));

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => "📷 已收到 {$received}/{$imageSet->total()} 張，請稍候...",
                ]),
            ]);
        }
    }

    private function replyNameChoiceMessage(string $replyToken, int $count): void
    {
        $this->lineMessagingClient->replyMessage($replyToken, [
            new \LINE\Clients\MessagingApi\Model\TextMessage([
                'type' => 'text',
                'text' => "已收到 {$count} 張圖片，請選擇魚類名稱：",
                'quickReply' => [
                    'items' => [
                        [
                            'type' => 'action',
                            'action' => [
                                'type' => 'postback',
                                'label' => '🔤 使用預設名稱',
                                'data' => 'action=create_fish_with_default_name',
                                'displayText' => '使用預設名稱',
                            ],
                        ],
                        [
                            'type' => 'action',
                            'action' => [
                                'type' => 'postback',
                                'label' => '✏️ 輸入自訂名稱',
                                'data' => 'action=create_fish_need_name',
                                'displayText' => '輸入自訂名稱',
                            ],
                        ],
                        [
                            'type' => 'action',
                            'action' => [
                                'type' => 'postback',
                                'label' => '❌ 取消',
                                'data' => 'action=cancel_create_fish',
                                'displayText' => '取消新增',
                            ],
                        ],
                    ],
                ],
            ]),
        ]);
    }

    /**
     * 處理「隨機命名」請求
     */
    protected function handleRandomUnknownFish(string $replyToken, bool $canAccessAudio = false): void
    {
        try {
            // 查詢隨機的「我不知道」魚類
            $request = Request::create('/prefix/api/fishs/random-unknown', 'GET');
            $response = $this->apiFishController->randomUnknownFish();
            $data = $response->getData(true);

            if (empty($data['data'])) {
                $this->lineMessagingClient->replyMessage($replyToken, [
                    new \LINE\Clients\MessagingApi\Model\TextMessage([
                        'type' => 'text',
                        'text' => '目前沒有待命名的魚類。',
                    ]),
                ]);

                return;
            }

            $fish = $data['data'];

            // 建立帶 Quick Reply 的魚類卡片
            $card = $this->lineFishMessageBuilder->buildFishCardWithQuickReply($fish, $canAccessAudio);

            // 回覆訊息
            $this->lineMessagingClient->replyMessage($replyToken, [$card]);

        } catch (\Exception $e) {
            Log::error('LINE Bot handle random unknown fish failed', [
                'error' => $e->getMessage(),
            ]);

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '查詢時發生錯誤，請稍後再試。',
                ]),
            ]);
        }
    }

    /**
     * 處理修改魚類名稱
     */
    protected function handleRenameFish(string $userId, int $fishId, string $newName, string $replyToken): void
    {
        try {
            // 直接更新資料庫（不透過 HTTP Request）
            $fish = Fish::find($fishId);

            if (! $fish) {
                throw new \Exception('Fish not found');
            }

            $fish->update(['name' => $newName]);

            // 清除狀態
            Cache::forget("line_user_{$userId}_renaming_fish");

            // 檢查是否有音檔
            if (empty($fish->audio_filename)) {
                // 沒有音檔，詢問是否要新增
                $message = new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => "✅ 已將魚類名稱更新為：{$newName}\n\n是否要新增發音？",
                ]);

                $message->setQuickReply([
                    'items' => [
                        [
                            'type' => 'action',
                            'action' => [
                                'type' => 'postback',
                                'label' => '🎤 新增發音',
                                'data' => "action=start_add_audio&fish_id={$fishId}",
                                'displayText' => '新增發音',
                            ],
                        ],
                        [
                            'type' => 'action',
                            'action' => [
                                'type' => 'postback',
                                'label' => '❌ 不用了',
                                'data' => 'action=skip',
                                'displayText' => '不用了',
                            ],
                        ],
                    ],
                ]);
            } else {
                // 已有音檔
                $message = new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => "✅ 已將魚類名稱更新為：{$newName}",
                ]);
            }

            $this->lineMessagingClient->replyMessage($replyToken, [$message]);

        } catch (\Exception $e) {
            Log::error('LINE Bot rename fish failed', [
                'userId' => $userId,
                'fishId' => $fishId,
                'newName' => $newName,
                'error' => $e->getMessage(),
            ]);

            // 清除狀態
            Cache::forget("line_user_{$userId}_renaming_fish");

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '❌ 更新名稱時發生錯誤，請稍後再試。',
                ]),
            ]);
        }
    }

    /**
     * 處理語音訊息
     */
    protected function handleAudioMessage(MessageEvent $event, string $replyToken): void
    {
        $userId = $event->getSource()->getUserId();
        $messageId = $event->getMessage()->getId();

        Log::info('LINE Bot received audio message', [
            'userId' => $userId,
            'messageId' => $messageId,
        ]);

        // 檢查是否正在新增發音
        $fishId = Cache::get("line_user_{$userId}_adding_audio");

        if (! $fishId) {
            // 沒有在新增發音狀態，提示用戶
            Log::warning('LINE Bot audio received without active state', [
                'userId' => $userId,
            ]);

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '請先點擊「🎤 新增發音」按鈕',
                ]),
            ]);

            return;
        }

        try {
            // 檢查時長（LINE 提供的是毫秒，容許 5.1 秒以內）
            $duration = $event->getMessage()->getDuration();

            Log::info('LINE Bot audio duration check', [
                'userId' => $userId,
                'fishId' => $fishId,
                'duration' => $duration,
            ]);

            if ($duration > 5100) { // 5100ms = 5.1秒，給予 100ms 容差
                // 保留狀態，讓使用者可以直接重錄
                Log::warning('LINE Bot audio duration exceeded', [
                    'userId' => $userId,
                    'fishId' => $fishId,
                    'duration' => $duration,
                    'max_allowed' => 5100,
                ]);

                $retryMessage = new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '❌ 錄音超過 5 秒，請重新錄製（限 5 秒以內）',
                ]);
                $retryMessage->setQuickReply([
                    'items' => [
                        [
                            'type' => 'action',
                            'action' => [
                                'type' => 'postback',
                                'label' => '🔄 重新錄製',
                                'data' => "action=retry_audio&fish_id={$fishId}",
                                'displayText' => '重新錄製',
                            ],
                        ],
                    ],
                ]);
                $this->lineMessagingClient->replyMessage($replyToken, [$retryMessage]);

                return;
            }

            Log::info('LINE Bot downloading audio content', [
                'userId' => $userId,
                'fishId' => $fishId,
                'messageId' => $messageId,
            ]);

            // 下載語音內容
            try {
                $audioBlob = $this->lineMessagingClient->getMessageContent($messageId);
            } catch (\Exception $e) {
                // 保留狀態，讓使用者可以重試
                Log::error('LINE Bot failed to download audio from LINE API', [
                    'userId' => $userId,
                    'fishId' => $fishId,
                    'messageId' => $messageId,
                    'error' => $e->getMessage(),
                    'error_code' => $e->getCode(),
                    'exception_class' => get_class($e),
                    'trace' => $e->getTraceAsString(),
                ]);

                $retryMessage = new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '❌ 無法下載音檔，請稍後再試',
                ]);
                $retryMessage->setQuickReply([
                    'items' => [
                        [
                            'type' => 'action',
                            'action' => [
                                'type' => 'postback',
                                'label' => '🔄 重新錄製',
                                'data' => "action=retry_audio&fish_id={$fishId}",
                                'displayText' => '重新錄製',
                            ],
                        ],
                    ],
                ]);
                $this->lineMessagingClient->replyMessage($replyToken, [$retryMessage]);

                return;
            }

            // 記錄音檔的詳細資訊
            Log::info('LINE Bot audio details', [
                'userId' => $userId,
                'fishId' => $fishId,
                'messageId' => $messageId,
                'size' => strlen($audioBlob),
                'duration' => $duration,
                'first_bytes' => bin2hex(substr($audioBlob, 0, 16)), // 記錄前 16 bytes
            ]);

            // 驗證音檔
            if (! $this->validateAudioBlob($audioBlob)) {
                // 保留狀態，讓使用者可以重錄
                Log::warning('LINE Bot audio validation failed', [
                    'userId' => $userId,
                    'fishId' => $fishId,
                    'messageId' => $messageId,
                ]);

                $retryMessage = new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '❌ 音檔格式不正確，請重新錄製',
                ]);
                $retryMessage->setQuickReply([
                    'items' => [
                        [
                            'type' => 'action',
                            'action' => [
                                'type' => 'postback',
                                'label' => '🔄 重新錄製',
                                'data' => "action=retry_audio&fish_id={$fishId}",
                                'displayText' => '重新錄製',
                            ],
                        ],
                    ],
                ]);
                $this->lineMessagingClient->replyMessage($replyToken, [$retryMessage]);

                return;
            }

            // 儲存音檔（傳遞實際 duration）
            $this->saveFishAudio($userId, $fishId, $audioBlob, $duration, $replyToken);

        } catch (\Exception $e) {
            // 清除使用者狀態
            Cache::forget("line_user_{$userId}_adding_audio");

            Log::error('LINE Bot handle audio message failed', [
                'userId' => $userId,
                'fishId' => $fishId,
                'messageId' => $messageId,
                'error' => $e->getMessage(),
                'error_code' => $e->getCode(),
                'exception_class' => get_class($e),
                'trace' => $e->getTraceAsString(),
            ]);

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '❌ 處理音檔時發生錯誤，請稍後再試',
                ]),
            ]);
        }
    }

    /**
     * 驗證音檔格式和完整性
     *
     * @param  string  $audioBlob  音檔二進位資料
     * @return bool 驗證是否通過
     */
    protected function validateAudioBlob(string $audioBlob): bool
    {
        // 檢查檔案大小（至少 100 bytes）
        $size = strlen($audioBlob);
        if ($size < 100) {
            Log::error('Audio blob too small', ['size' => $size]);

            return false;
        }

        Log::info('Audio blob size validation passed', ['size' => $size]);

        // 檢查 M4A 檔案簽名（magic bytes）
        // M4A 檔案通常在前 32 bytes 內包含 "ftyp" 標記
        $header = substr($audioBlob, 0, min(32, $size));
        $hasFtypSignature = strpos($header, 'ftyp') !== false;

        if (! $hasFtypSignature) {
            Log::warning('Audio blob missing M4A signature', [
                'header_hex' => bin2hex($header),
                'header_length' => strlen($header),
            ]);
            // 不拒絕，因為有些 M4A 格式可能略有不同
            // 但記錄警告以便追蹤
        } else {
            Log::info('Audio blob M4A signature found', [
                'ftyp_position' => strpos($header, 'ftyp'),
            ]);
        }

        // 驗證通過
        Log::info('Audio blob validation passed', [
            'size' => $size,
            'has_ftyp' => $hasFtypSignature,
        ]);

        return true;
    }

    /** 新增發音前的檢查，有問題回傳要給使用者的訊息，沒問題回傳 null。 */
    protected function audioPrecheckError(int $fishId, ?string $tribe, ?string $spokenName, bool $byTribe = false): ?string
    {
        if (! $tribe || ! in_array($tribe, config('fish_options.tribes', []), true)) {
            return '❌ 部落資料無效，請重新操作。';
        }
        $fish = Fish::find($fishId);
        if (! $fish) {
            return null;
        }
        $recordings = app(FishAudioRecordingService::class);
        if ($byTribe || $recordings->hasTribeNames($fish)) {
            // 先選部落的流程：（部落、名稱）必須還是這條魚的部落名稱（選完之後可能被改掉、刪掉，連最後一筆都刪掉也算過期）
            $tribeNames = $recordings->namesOfTribe($fish, (string) $tribe);
            if (! $byTribe || $tribeNames === [] || ($spokenName !== null && ! in_array($spokenName, $tribeNames, true))) {
                return LineAudioFlowState::MESSAGE_NAME_CHANGED;
            }

            return $spokenName === null && count($tribeNames) > 1 ? LineAudioFlowState::MESSAGE_EXPIRED : null;
        }

        $names = app(FishNameSplitter::class)->split($fish->name);
        if ($names === []) {
            return '❌ 這隻魚還沒有名稱，請先到網站編輯名稱再新增發音。';
        }
        if ($spokenName === null) {
            // 單一名稱自動帶入；多名稱一定要先選過拼字
            return count($names) > 1 ? LineAudioFlowState::MESSAGE_EXPIRED : null;
        }

        return in_array($spokenName, $names, true) ? null : LineAudioFlowState::MESSAGE_NAME_CHANGED;
    }

    /**
     * 儲存魚類發音檔案（使用 LINE 專用的上傳服務）
     */
    protected function saveFishAudio(string $userId, int $fishId, string $audioBlob, int $duration, string $replyToken): void
    {
        $flow = app(LineAudioFlowState::class);

        try {
            Log::info('LINE Bot saving audio', [
                'userId' => $userId,
                'fishId' => $fishId,
                'blobSize' => strlen($audioBlob),
                'duration' => $duration,
            ]);

            // 上傳前先檢查：部落要是可選的部落；魚名不能是空的；所選拼字要還在魚名內
            $tribe = Cache::get("line_user_{$userId}_audio_tribe");
            $spokenName = $flow->selectedName($userId);
            $byTribe = $flow->isByTribe($userId);
            $precheckError = $this->audioPrecheckError($fishId, $tribe, $spokenName, $byTribe);
            if ($precheckError) {
                $flow->clear($userId);
                $this->replyPlainText($replyToken, $precheckError);

                return;
            }

            $filename = $this->uploadLineAudioFile($userId, $fishId, $audioBlob, $duration);
            $this->persistLineAudio($userId, $fishId, $filename, $tribe, $spokenName, $duration, $byTribe);

            $flow->clear($userId);

            Log::info('LINE Bot audio saved successfully', [
                'userId' => $userId,
                'fishId' => $fishId,
                'filename' => $filename,
                'duration' => $duration,
            ]);

            $this->replyPlainText(
                $replyToken,
                "✅ 發音檔已成功新增！\n💡 再錄一次會新增另一段，不會蓋掉舊的\n管理發音：".url("/fish/{$fishId}/audio-list")
            );
        } catch (\Exception $e) {
            $this->replyAudioSaveFailed($userId, $fishId, $replyToken, $e);
        }
    }

    /** 儲存失敗：清除錄音狀態、記錄錯誤，並回覆使用者。 */
    private function replyAudioSaveFailed(string $userId, int $fishId, string $replyToken, \Exception $e): void
    {
        Cache::forget("line_user_{$userId}_adding_audio");

        Log::error('LINE Bot save fish audio failed', [
            'userId' => $userId,
            'fishId' => $fishId,
            'error' => $e->getMessage(),
            'error_code' => $e->getCode(),
            'exception_class' => get_class($e),
            'trace' => $e->getTraceAsString(),
        ]);

        // 寫入服務依重讀的魚名驗證：上傳後才發現名稱已變更
        if ($e->getPrevious() instanceof \InvalidArgumentException) {
            app(LineAudioFlowState::class)->clear($userId);
            $this->replyPlainText($replyToken, LineAudioFlowState::MESSAGE_NAME_CHANGED);

            return;
        }

        $this->replyPlainText($replyToken, '❌ 儲存音檔時發生錯誤，請稍後再試');
    }

    /** 上傳音檔到 S3（LINE 專用流程），回傳檔名；失敗時清除錄音狀態並往上丟。 */
    private function uploadLineAudioFile(string $userId, int $fishId, string $audioBlob, int $duration): string
    {
        try {
            return app(\App\Services\LineUploadService::class)->uploadLineAudio($audioBlob);
        } catch (\Exception $e) {
            Cache::forget("line_user_{$userId}_adding_audio");

            Log::error('LINE Bot failed to upload audio to S3', [
                'userId' => $userId,
                'fishId' => $fishId,
                'blobSize' => strlen($audioBlob),
                'duration' => $duration,
                'error' => $e->getMessage(),
                'error_code' => $e->getCode(),
                'exception_class' => get_class($e),
                'trace' => $e->getTraceAsString(),
            ]);

            throw new \Exception('Failed to upload audio to S3: '.$e->getMessage(), 0, $e);
        }
    }

    /** 新增一筆錄音（不覆蓋舊的）；失敗時刪除剛上傳的音檔（避免孤兒檔案）並往上丟。 */
    private function persistLineAudio(string $userId, int $fishId, string $filename, string $tribe, ?string $spokenName, int $duration, bool $byTribe = false): void
    {
        try {
            $fish = Fish::find($fishId);
            if (! $fish) {
                Log::error('LINE Bot fish not found when saving audio', [
                    'userId' => $userId,
                    'fishId' => $fishId,
                    'filename' => $filename,
                ]);
                throw new \Exception('Fish not found with ID: '.$fishId);
            }

            $recordedBy = User::where('line_user_id', $userId)->value('id');
            app(FishAudioRecordingService::class)->create($fish, $spokenName, $tribe, $filename, $duration, $recordedBy, $byTribe);
        } catch (\Exception $e) {
            Cache::forget("line_user_{$userId}_adding_audio");

            Log::error('LINE Bot failed to update database', [
                'userId' => $userId,
                'fishId' => $fishId,
                'filename' => $filename,
                'duration' => $duration,
                'error' => $e->getMessage(),
                'error_code' => $e->getCode(),
                'exception_class' => get_class($e),
                'trace' => $e->getTraceAsString(),
            ]);

            $this->deleteOrphanedAudio($filename);

            throw new \Exception('Failed to update database: '.$e->getMessage(), 0, $e);
        }
    }

    private function deleteOrphanedAudio(string $filename): void
    {
        try {
            $audioFolder = app(\App\Contracts\StorageServiceInterface::class)->getAudioFolder();
            Storage::disk('s3')->delete($audioFolder.'/'.$filename);
            Log::info('LINE Bot deleted orphaned audio file after database failure', ['filename' => $filename]);
        } catch (\Exception $deleteException) {
            Log::error('LINE Bot failed to delete orphaned audio file after database failure', [
                'filename' => $filename,
                'error' => $deleteException->getMessage(),
            ]);
        }
    }

    /** 新增發音第一步：魚名有多個拼字先請使用者選，只有一個就直接選部落。 */
    private function startAddAudio(string $userId, array $params, string $replyToken): void
    {
        $this->clearBatchCaptureState($userId);
        $this->clearLineKnowledgeState($userId);
        // 重新開始一律先清掉前一次的流程，即使這次因為魚名空白等原因開不起來
        app(LineAudioFlowState::class)->clear($userId);

        $fish = Fish::find((int) ($params['fish_id'] ?? 0));
        if (! $fish) {
            $this->replyPlainText($replyToken, '❌ 無法取得魚類資料，請重新操作。');

            return;
        }

        // 魚有部落名稱：先選部落（只列有名稱的部落），再從該部落的名稱選
        $recordings = app(FishAudioRecordingService::class);
        if ($recordings->hasTribeNames($fish)) {
            app(LineAudioFlowState::class)->beginByTribe($userId, $fish->id);
            $tribesWithNames = array_values(array_filter(config('fish_options.tribes', []), fn ($t) => $recordings->namesOfTribe($fish, $t) !== []));
            $this->replyAudioTribeChoices($replyToken, $userId, $fish->id, "🎤 新增發音\n\n請先選擇你來自哪個部落：", $tribesWithNames);

            return;
        }

        $names = app(FishNameSplitter::class)->split($fish->name);
        if ($names === []) {
            $this->replyPlainText($replyToken, '❌ 這隻魚還沒有名稱，請先到網站編輯名稱再新增發音。');

            return;
        }
        if (count($names) > LineAudioFlowState::MAX_CHOICES) {
            $this->replyPlainText($replyToken, '❌ 這隻魚的名稱超過 '.LineAudioFlowState::MAX_CHOICES.' 個，LINE 無法列出，請到網站新增發音。');

            return;
        }

        app(LineAudioFlowState::class)->begin($userId, $fish->id, $names);

        if (count($names) > 1) {
            $this->replyAudioNameChoices($replyToken, $fish->id, $names);

            return;
        }
        $this->replyAudioTribeChoices($replyToken, $userId, $fish->id, "🎤 新增發音\n\n請先選擇你來自哪個部落：");
    }

    /** 列出各拼字（序號. 完整拼字）與選擇按鈕；按鈕文字超過 20 字截斷，靠序號分辨。 */
    private function replyAudioNameChoices(string $replyToken, int $fishId, array $names): void
    {
        $lines = [];
        $items = [];
        foreach ($names as $index => $name) {
            $number = $index + 1;
            $lines[] = "{$number}. {$name}";
            $items[] = [
                'type' => 'action',
                'action' => [
                    'type' => 'postback',
                    'label' => mb_substr("{$number}. {$name}", 0, self::LINE_QUICK_REPLY_LABEL_LIMIT),
                    'data' => "action=select_name_for_audio&fish_id={$fishId}&idx={$index}",
                    'displayText' => "選擇拼字：{$name}",
                ],
            ];
        }

        $message = new \LINE\Clients\MessagingApi\Model\TextMessage([
            'type' => 'text',
            'text' => "🎤 新增發音\n\n這隻魚有多個拼字，要錄哪一個？\n".implode("\n", $lines),
        ]);
        $message->setQuickReply(['items' => $items]);
        $this->lineMessagingClient->replyMessage($replyToken, [$message]);
    }

    /** 選部落的快速回覆；同時記下「等待選部落」的魚（按鈕的魚編號要與它一致）。 */
    private function replyAudioTribeChoices(string $replyToken, string $userId, int $fishId, string $text, ?array $onlyTribes = null): void
    {
        Cache::put("line_user_{$userId}_pending_audio_fish", $fishId, now()->addMinutes(5));

        $tribeItems = array_map(fn ($tribe) => [
            'type' => 'action',
            'action' => [
                'type' => 'postback',
                'label' => ucfirst($tribe),
                'data' => "action=select_tribe_for_audio&fish_id={$fishId}&tribe={$tribe}",
                'displayText' => '選擇部落：'.ucfirst($tribe),
            ],
        ], $onlyTribes ?? config('fish_options.tribes', []));

        $message = new \LINE\Clients\MessagingApi\Model\TextMessage(['type' => 'text', 'text' => $text]);
        $message->setQuickReply(['items' => $tribeItems]);
        $this->lineMessagingClient->replyMessage($replyToken, [$message]);
    }

    /** 新增發音（多名稱的魚）：記下所選拼字，接著選部落。 */
    private function selectNameForAudio(string $userId, array $params, string $replyToken): void
    {
        $fishId = (int) ($params['fish_id'] ?? 0);
        $fish = Fish::find($fishId);
        $flow = app(LineAudioFlowState::class);
        $byTribe = $flow->isByTribe($userId);
        $tribe = Cache::get("line_user_{$userId}_audio_tribe");
        $currentNames = $fish
            ? ($byTribe ? app(FishAudioRecordingService::class)->namesOfTribe($fish, (string) $tribe) : app(FishNameSplitter::class)->split($fish->name))
            : [];

        try {
            $name = $flow->chooseName($userId, $fishId, (int) ($params['idx'] ?? -1), $currentNames);
        } catch (\DomainException $e) {
            $this->replyPlainText($replyToken, $e->getMessage());

            return;
        }

        if ($byTribe) {
            // 先選部落的流程：名稱是第二步，選完就可以錄音
            $this->replyAudioReady($replyToken, $userId, $fishId, (string) $tribe, $name);

            return;
        }

        $this->replyAudioTribeChoices($replyToken, $userId, $fishId, "🎤 新增發音（{$name}）\n\n請先選擇你來自哪個部落：");
    }

    /** 新增發音：選好部落後進入錄音。流程不是這隻魚、或前面的步驟沒做（過期）一律拒絕。 */
    private function selectTribeForAudio(string $userId, array $params, string $replyToken): void
    {
        $fishId = (int) ($params['fish_id'] ?? 0);
        $tribe = $params['tribe'] ?? null;
        $flow = app(LineAudioFlowState::class);

        if (! $flow->owns($userId, $fishId) || (int) Cache::get("line_user_{$userId}_pending_audio_fish") !== $fishId) {
            $this->replyPlainText($replyToken, LineAudioFlowState::MESSAGE_EXPIRED);

            return;
        }
        if (! $tribe || ! in_array($tribe, config('fish_options.tribes', []), true)) {
            $this->replyPlainText($replyToken, '❌ 部落資料無效，請重新操作。');

            return;
        }

        if ($flow->isByTribe($userId)) {
            $this->selectTribeThenName($userId, $fishId, $tribe, $replyToken);

            return;
        }

        // 儲存部落選擇與錄音狀態到 Cache（5 分鐘過期）
        Cache::put("line_user_{$userId}_audio_tribe", $tribe, now()->addMinutes(5));
        Cache::put("line_user_{$userId}_adding_audio", $fishId, now()->addMinutes(5));
        Cache::forget("line_user_{$userId}_pending_audio_fish");
        $flow->touch($userId);

        $name = $flow->selectedName($userId);
        $this->replyPlainText(
            $replyToken,
            '✅ 已選擇部落：'.ucfirst($tribe).($name ? "\n拼字：{$name}" : '')."\n\n🎤 請錄製魚類發音（限 5 秒以內）\n💡 再錄一次會新增另一段，不會蓋掉舊的"
        );
    }

    /** 魚有部落名稱的流程：部落選好後，只有一個名稱就帶入並開始錄音，多個名稱請使用者選。 */
    private function selectTribeThenName(string $userId, int $fishId, string $tribe, string $replyToken): void
    {
        $flow = app(LineAudioFlowState::class);
        $fish = Fish::find($fishId);
        $names = $fish ? app(FishAudioRecordingService::class)->namesOfTribe($fish, $tribe) : [];
        if ($names === []) {
            $flow->clear($userId);
            $this->replyPlainText($replyToken, LineAudioFlowState::MESSAGE_NAME_CHANGED);

            return;
        }
        if (count($names) > LineAudioFlowState::MAX_CHOICES) {
            $flow->clear($userId);
            $this->replyPlainText($replyToken, '❌ 這個部落的名稱超過 '.LineAudioFlowState::MAX_CHOICES.' 個，LINE 無法列出，請到網站新增發音。');

            return;
        }

        Cache::put("line_user_{$userId}_audio_tribe", $tribe, now()->addMinutes(5));
        Cache::forget("line_user_{$userId}_pending_audio_fish");
        if (count($names) === 1) {
            $flow->bindName($userId, $names[0]);
            $this->replyAudioReady($replyToken, $userId, $fishId, $tribe, $names[0]);

            return;
        }
        $flow->offerChoices($userId, $names);
        $flow->touch($userId);
        $this->replyAudioNameChoices($replyToken, $fishId, $names);
    }

    /** 部落與名稱都選好了：開始接收錄音。 */
    private function replyAudioReady(string $replyToken, string $userId, int $fishId, string $tribe, string $name): void
    {
        Cache::put("line_user_{$userId}_audio_tribe", $tribe, now()->addMinutes(5));
        Cache::put("line_user_{$userId}_adding_audio", $fishId, now()->addMinutes(5));
        Cache::forget("line_user_{$userId}_pending_audio_fish");
        app(LineAudioFlowState::class)->touch($userId);

        $this->replyPlainText(
            $replyToken,
            '✅ 已選擇部落：'.ucfirst($tribe)."\n名稱：{$name}\n\n🎤 請錄製魚類發音（限 5 秒以內）\n💡 再錄一次會新增另一段，不會蓋掉舊的"
        );
    }

    /** 重新錄製：沿用已選的拼字與部落；流程已過期就拒絕。 */
    private function retryAudio(string $userId, array $params, string $replyToken): void
    {
        $fishId = (int) ($params['fish_id'] ?? 0);
        $flow = app(LineAudioFlowState::class);

        if (! $flow->canRecord($userId, $fishId)) {
            $this->replyPlainText($replyToken, LineAudioFlowState::MESSAGE_EXPIRED);

            return;
        }

        // 更新 Cache TTL，再給 5 分鐘
        Cache::put("line_user_{$userId}_adding_audio", $fishId, now()->addMinutes(5));
        Cache::put("line_user_{$userId}_audio_tribe", Cache::get("line_user_{$userId}_audio_tribe"), now()->addMinutes(5));
        $flow->touch($userId);

        $this->replyPlainText($replyToken, "🎤 請重新錄製（限 5 秒以內）\n💡 再錄一次會新增另一段，不會蓋掉舊的");
    }

    private function replyPlainText(string $replyToken, string $text): void
    {
        $this->lineMessagingClient->replyMessage($replyToken, [
            new \LINE\Clients\MessagingApi\Model\TextMessage(['type' => 'text', 'text' => $text]),
        ]);
    }

    protected function browseProtectedActions(): array
    {
        return [
            'browse_oyod',
            'browse_rahet',
            'browse_tribes_menu',
            'browse_tribe_data',
            'random_browse',
            'browse_next',
            'browse_knowledge',
            'random_unknown_fish',
            'view_captures',
        ];
    }

    protected function audioProtectedActions(): array
    {
        return ['play_audio', 'no_audio'];
    }

    protected function replyBrowsePermissionDenied(string $replyToken): void
    {
        $this->lineMessagingClient->replyMessage($replyToken, [
            new \LINE\Clients\MessagingApi\Model\TextMessage([
                'type' => 'text',
                'text' => '⚠️ 你的帳號尚未開通瀏覽權限，請聯繫管理者。',
            ]),
        ]);
    }

    /**
     * 處理 Postback 事件
     */
    protected function handlePostback($event, string $replyToken): void
    {
        try {
            // 解析 postback data
            $data = $event->getPostback()->getData();
            parse_str($data, $params);
            $userId = $event->getSource()->getUserId();

            Log::info('LINE Bot received postback', ['data' => $data, 'params' => $params]);

            $action = $params['action'] ?? '';

            // 補漏網之魚：確保使用者有被記錄
            $this->upsertLineUserByProfile($userId);

            // 編輯 action 與影音 action 使用彼此獨立的權限判斷
            $role = $this->lineUserService->getRole($userId);
            $isEditor = in_array($role, ['editor', 'admin'], true);
            $canAccessAudio = User::roleCanAccessAudio($role);
            $canAccessLocation = User::roleCanAccessLocation($role);

            if (in_array($action, $this->audioProtectedActions(), true) && ! $canAccessAudio) {
                $this->lineMessagingClient->replyMessage($replyToken, [
                    new \LINE\Clients\MessagingApi\Model\TextMessage([
                        'type' => 'text',
                        'text' => '⚠️ 此功能僅限田調人員使用。',
                    ]),
                ]);

                return;
            }

            // 需要 editor/admin 角色的受保護 action
            // 注意：start_rename 與 start_add_audio 亦需保護，
            // 防止 viewer 透過舊訊息的按鈕繞過 UI 限制直接觸發後端操作。
            $protectedActions = [
                'start_create_fish',
                'provide_clue',
                'start_rename',
                'start_add_audio',
                'select_name_for_audio',
                ...$this->knowledgeProtectedActions(),
                ...$this->lineBatchCaptureFlowService->protectedActions(),
            ];
            if (in_array($action, $protectedActions) && ! $isEditor) {
                $this->lineMessagingClient->replyMessage($replyToken, [
                    new \LINE\Clients\MessagingApi\Model\TextMessage([
                        'type' => 'text',
                        'text' => '⚠️ 您沒有此功能的使用權限。',
                    ]),
                ]);

                return;
            }
            if (in_array($action, $this->browseProtectedActions(), true) && $role === 'guest') {
                $this->replyBrowsePermissionDenied($replyToken);

                return;
            }

            // ==========================================
            // 圖文選單功能（Rich Menu）
            // ==========================================

            // A: 瀏覽 oyod 類魚（food_category 篩選）
            if ($action === 'browse_oyod') {
                $this->clearBatchCaptureState($userId);
                $this->clearLineKnowledgeState($userId);
                $this->handleBrowseByFilter($replyToken, 'food_category', 'oyod', 1, 'Oyod 類魚', $canAccessAudio);

                return;
            }

            // B: 瀏覽 rahet 類魚（food_category 篩選）
            if ($action === 'browse_rahet') {
                $this->clearBatchCaptureState($userId);
                $this->clearLineKnowledgeState($userId);
                $this->handleBrowseByFilter($replyToken, 'food_category', 'rahet', 1, 'Rahet 類魚', $canAccessAudio);

                return;
            }

            // C: 瀏覽資料總選單 (Flex Carousel 部落選擇)
            if ($action === 'browse_tribes_menu') {
                $this->clearAllCreateFishCache($userId);
                $this->clearBatchCaptureState($userId);
                $this->clearLineKnowledgeState($userId);

                $messages = $this->lineMenuMessageBuilder->buildBrowseTribesMenu();

                $this->lineMessagingClient->replyMessage($replyToken, $messages);

                return;
            }

            // C-1: 瀏覽特定部落資料
            if ($action === 'browse_tribe_data') {
                $this->clearAllCreateFishCache($userId);
                $this->clearBatchCaptureState($userId);
                $this->clearLineKnowledgeState($userId);

                $tribe = $params['tribe'] ?? 'iraraley';
                $validTribes = config('fish_options.tribes', []);
                if (! in_array($tribe, $validTribes)) {
                    $tribe = 'iraraley'; // Fallback
                }

                $this->handleBrowseByFilter($replyToken, 'tribe', $tribe, 1, ucfirst($tribe).' 部落', $canAccessAudio);

                return;
            }

            // E: 隨機瀏覽魚類
            if ($action === 'random_browse') {
                $this->clearAllCreateFishCache($userId);
                $this->clearBatchCaptureState($userId);
                $this->clearLineKnowledgeState($userId);

                $this->handleRandomBrowse($replyToken, $canAccessAudio);

                return;
            }

            // F: 提供線索（隨機「我不知道」魚）
            if ($action === 'provide_clue') {
                // 清除新增魚類流程的殘留狀態
                $this->clearAllCreateFishCache($userId);
                $this->clearBatchCaptureState($userId);
                $this->clearLineKnowledgeState($userId);

                $this->handleRandomUnknownFish($replyToken, $canAccessAudio);

                return;
            }

            // ==========================================
            // 新增魚類功能
            // ==========================================

            // G: 開始新增魚類流程（Rich Menu 觸發）
            if ($action === 'start_create_fish') {
                $this->clearBatchCaptureState($userId);
                $this->clearLineKnowledgeState($userId);
                Cache::put("line_user_{$userId}_create_fish_state", 'waiting_image', now()->addMinutes(5));

                $this->lineMessagingClient->replyMessage($replyToken, [
                    new \LINE\Clients\MessagingApi\Model\TextMessage([
                        'type' => 'text',
                        'text' => "🐟 新增魚類\n\n請傳送魚類圖片（最多 5 張）",
                        'quickReply' => [
                            'items' => [
                                [
                                    'type' => 'action',
                                    'action' => [
                                        'type' => 'postback',
                                        'label' => '❌ 取消',
                                        'data' => 'action=cancel_create_fish',
                                        'displayText' => '取消新增',
                                    ],
                                ],
                            ],
                        ],
                    ]),
                ]);

                return;
            }

            if ($action === 'start_add_knowledge') {
                $this->clearBatchCaptureState($userId);
                $this->clearLineKnowledgeState($userId);

                $fishId = (int) ($params['fish_id'] ?? 0);
                $fish = Fish::find($fishId);

                if (! $fish) {
                    $this->lineMessagingClient->replyMessage($replyToken, [
                        new \LINE\Clients\MessagingApi\Model\TextMessage([
                            'type' => 'text',
                            'text' => '❌ 無法取得魚類資料，請重新操作。',
                        ]),
                    ]);

                    return;
                }

                Cache::put($this->knowledgeStateKey($userId), 'waiting_locate_selection', now()->addMinutes(10));
                Cache::put($this->knowledgeFormKey($userId), [
                    'fish_id' => $fishId,
                ], now()->addMinutes(10));

                $this->lineMessagingClient->replyMessage($replyToken, [
                    $this->lineFishKnowledgeMessageBuilder->buildLocateSelector(),
                ]);

                return;
            }

            if ($action === 'browse_knowledge') {
                $this->clearBatchCaptureState($userId);
                $this->clearLineKnowledgeState($userId);

                $fishId = (int) ($params['fish_id'] ?? 0);
                $fish = Fish::find($fishId);

                if (! $fish) {
                    $this->lineMessagingClient->replyMessage($replyToken, [
                        new \LINE\Clients\MessagingApi\Model\TextMessage([
                            'type' => 'text',
                            'text' => '❌ 無法取得魚類資料，請重新操作。',
                        ]),
                    ]);

                    return;
                }

                $browseData = $this->fishNoteService->getBrowseDataForFish($fish);

                if ($browseData['total'] === 0) {
                    $this->lineMessagingClient->replyMessage($replyToken, [
                        new \LINE\Clients\MessagingApi\Model\TextMessage([
                            'type' => 'text',
                            'text' => "ℹ️ {$fish->name} 目前還沒有進階知識。",
                        ]),
                    ]);

                    return;
                }

                $this->lineMessagingClient->replyMessage($replyToken, [
                    $this->lineFishKnowledgeMessageBuilder->buildBrowseKnowledgeCard(
                        $fish->name,
                        $browseData['notes'],
                        $browseData['total']
                    ),
                ]);

                return;
            }

            if ($action === 'select_knowledge_locate') {
                if (Cache::get($this->knowledgeStateKey($userId)) !== 'waiting_locate_selection') {
                    $this->replyKnowledgeFlowExpired($replyToken);

                    return;
                }

                $locate = $params['locate'] ?? null;
                $form = Cache::get($this->knowledgeFormKey($userId), []);
                $validTribes = config('fish_options.tribes', []);

                if (empty($form['fish_id']) || ! $locate || ! in_array($locate, $validTribes, true)) {
                    $this->lineMessagingClient->replyMessage($replyToken, [
                        new \LINE\Clients\MessagingApi\Model\TextMessage([
                            'type' => 'text',
                            'text' => '❌ 部落資料無效，請重新選擇。',
                        ]),
                        $this->lineFishKnowledgeMessageBuilder->buildLocateSelector(),
                    ]);

                    return;
                }

                $form['locate'] = $locate;
                Cache::put($this->knowledgeStateKey($userId), 'waiting_note_type_selection', now()->addMinutes(10));
                Cache::put($this->knowledgeFormKey($userId), $form, now()->addMinutes(10));

                $this->lineMessagingClient->replyMessage($replyToken, [
                    $this->lineFishKnowledgeMessageBuilder->buildNoteTypeSelector(),
                ]);

                return;
            }

            if ($action === 'select_knowledge_note_type') {
                if (Cache::get($this->knowledgeStateKey($userId)) !== 'waiting_note_type_selection') {
                    $this->replyKnowledgeFlowExpired($replyToken);

                    return;
                }

                $noteType = $params['note_type'] ?? null;
                $form = Cache::get($this->knowledgeFormKey($userId), []);
                $validNoteTypes = config('fish_options.note_types', []);

                if (empty($form['fish_id']) || empty($form['locate']) || ! $noteType || ! in_array($noteType, $validNoteTypes, true)) {
                    $this->lineMessagingClient->replyMessage($replyToken, [
                        new \LINE\Clients\MessagingApi\Model\TextMessage([
                            'type' => 'text',
                            'text' => '❌ 分類資料無效，請重新選擇。',
                        ]),
                        $this->lineFishKnowledgeMessageBuilder->buildNoteTypeSelector(),
                    ]);

                    return;
                }

                $form['note_type'] = $noteType;
                Cache::put($this->knowledgeStateKey($userId), 'waiting_note_input', now()->addMinutes(10));
                Cache::put($this->knowledgeFormKey($userId), $form, now()->addMinutes(10));

                $this->lineMessagingClient->replyMessage($replyToken, [
                    $this->lineFishKnowledgeMessageBuilder->buildNotePromptMessage(),
                ]);

                return;
            }

            if ($action === 'cancel_add_knowledge') {
                $this->clearLineKnowledgeState($userId);

                $this->lineMessagingClient->replyMessage($replyToken, [
                    new \LINE\Clients\MessagingApi\Model\TextMessage([
                        'type' => 'text',
                        'text' => '✅ 已取消新增進階知識',
                    ]),
                ]);

                return;
            }

            // 使用預設名稱，進入捕獲資料流程
            if ($action === 'create_fish_with_default_name') {
                $images = Cache::get("line_user_{$userId}_create_fish_images", []);
                $fish = $this->fishService->createFishWithImages(null, $images);
                $this->clearAllCreateFishCache($userId);
                $this->lineCreateFishFormFlowService->startFormSession($userId, $replyToken, $fish->id, $images);

                return;
            }

            // 需要自訂名稱
            if ($action === 'create_fish_need_name') {
                Cache::put("line_user_{$userId}_create_fish_state", 'waiting_custom_name', now()->addMinutes(5));

                $this->lineMessagingClient->replyMessage($replyToken, [
                    new \LINE\Clients\MessagingApi\Model\TextMessage([
                        'type' => 'text',
                        'text' => '請輸入魚類名稱：',
                        'quickReply' => [
                            'items' => [
                                [
                                    'type' => 'action',
                                    'action' => [
                                        'type' => 'postback',
                                        'label' => '❌ 取消',
                                        'data' => 'action=cancel_create_fish',
                                        'displayText' => '取消新增',
                                    ],
                                ],
                            ],
                        ],
                    ]),
                ]);

                return;
            }

            // 取消新增魚類
            if ($action === 'cancel_create_fish') {
                $this->clearAllCreateFishCache($userId);
                $this->lineCreateFishFormFlowService->clearState($userId);

                $this->lineMessagingClient->replyMessage($replyToken, [
                    new \LINE\Clients\MessagingApi\Model\TextMessage([
                        'type' => 'text',
                        'text' => '✅ 已取消新增魚類',
                    ]),
                ]);

                return;
            }

            if ($this->lineCreateFishFormFlowService->hasActiveState($userId) &&
                $this->lineCreateFishFormFlowService->handlePostback($userId, $replyToken, $action, $params)) {
                return;
            }

            if ($this->lineBatchCaptureFlowService->handlePostback($userId, $replyToken, $action, $params)) {
                return;
            }

            // ==========================================
            // 發音相關功能
            // ==========================================

            // 🔊 播放發音
            if ($action === 'play_audio') {
                $fishId = (int) ($params['fish_id'] ?? 0);
                $fishName = $params['fish_name'] ?? '這條魚';
                $fish = Fish::find($fishId);

                if ($fish && ! empty($fish->audio_url)) {
                    $duration = $fish->audio_duration ?? 3000;

                    $this->lineMessagingClient->replyMessage($replyToken, [
                        new \LINE\Clients\MessagingApi\Model\TextMessage([
                            'type' => 'text',
                            'text' => "🔊 這是「{$fishName}」的發音：",
                        ]),
                        new \LINE\Clients\MessagingApi\Model\AudioMessage([
                            'type' => 'audio',
                            'originalContentUrl' => $fish->audio_url,
                            'duration' => $duration,
                        ]),
                    ]);
                } else {
                    $this->lineMessagingClient->replyMessage($replyToken, [
                        new \LINE\Clients\MessagingApi\Model\TextMessage([
                            'type' => 'text',
                            'text' => "🔇 找不到「{$fishName}」的發音檔案。",
                        ]),
                    ]);
                }

                return;
            }

            // 🔇 尚無發音
            if ($action === 'no_audio') {
                $fishName = $params['fish_name'] ?? '此魚';
                $fishId = (int) ($params['fish_id'] ?? 0);

                $message = new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => "🔇「{$fishName}」目前尚無發音紀錄。",
                ]);

                // 提示可以新增發音
                if ($fishId) {
                    $message->setQuickReply([
                        'items' => [
                            [
                                'type' => 'action',
                                'action' => [
                                    'type' => 'postback',
                                    'label' => '🎤 新增發音',
                                    'data' => "action=start_add_audio&fish_id={$fishId}",
                                    'displayText' => '新增發音',
                                ],
                            ],
                        ],
                    ]);
                }

                $this->lineMessagingClient->replyMessage($replyToken, [$message]);

                return;
            }

            // 分頁：下一頁瀏覽（由 Quick Reply 觸發）
            if ($action === 'browse_next') {
                $type = $params['type'] ?? '';
                $value = $params['value'] ?? '';
                $page = max(1, (int) ($params['page'] ?? 1));

                if ($type === 'food_category' || $type === 'tribe') {
                    if ($type === 'tribe') {
                        $title = ucfirst($value).' 部落';
                    } else {
                        $titleMap = [
                            'food_category:oyod' => 'Oyod 類魚',
                            'food_category:rahet' => 'Rahet 類魚',
                        ];
                        $title = $titleMap["{$type}:{$value}"] ?? '魚類瀏覽';
                    }
                    $this->handleBrowseByFilter($replyToken, $type, $value, $page, $title, $canAccessAudio);
                } else {
                    // 隨機瀏覽的下一頁
                    $this->handleRandomBrowse($replyToken, $canAccessAudio);
                }

                return;
            }

            // ==========================================
            // 原有功能
            // ==========================================

            // 處理隨機魚類請求
            if ($action === 'random_unknown_fish') {
                $this->handleRandomUnknownFish($replyToken, $canAccessAudio);

                return;
            }

            // 新增發音流程：（多名稱的魚）選拼字 → 選部落 → 錄音；狀態與驗證見 LineAudioFlowState
            if ($action === 'start_add_audio') {
                $this->startAddAudio($userId, $params, $replyToken);

                return;
            }

            if ($action === 'select_name_for_audio') {
                $this->selectNameForAudio($userId, $params, $replyToken);

                return;
            }

            if ($action === 'select_tribe_for_audio') {
                $this->selectTribeForAudio($userId, $params, $replyToken);

                return;
            }

            if ($action === 'retry_audio') {
                $this->retryAudio($userId, $params, $replyToken);

                return;
            }

            // 處理開始修改名稱
            if ($action === 'start_rename') {
                $this->clearBatchCaptureState($userId);
                $this->clearLineKnowledgeState($userId);
                $fishId = $params['fish_id'];

                // 儲存狀態到 Cache（5 分鐘過期）
                Cache::put("line_user_{$userId}_renaming_fish", $fishId, now()->addMinutes(5));

                $this->lineMessagingClient->replyMessage($replyToken, [
                    new \LINE\Clients\MessagingApi\Model\TextMessage([
                        'type' => 'text',
                        'text' => '請輸入新的魚類名稱：',
                    ]),
                ]);

                return;
            }

            // 處理查看捕獲紀錄請求
            if ($action === 'view_captures') {
                $fishId = $params['fish_id'];
                $fishName = $params['fish_name'] ?? '';

                // 重新查詢該魚類的完整資料（利用現有的 search API）
                $request = Request::create('/prefix/api/fishs/search', 'GET', ['q' => $fishName]);
                $response = $this->apiFishController->search($request);
                $data = $response->getData(true);

                if (! empty($data['data'])) {
                    // 找到對應的魚類資料
                    $fish = collect($data['data'])->firstWhere('id', (int) $fishId);

                    if ($fish && ! empty($fish['capture_records'])) {
                        // 建立捕獲紀錄輪播訊息
                        $captureRecords = $this->locationVisibilityService->filterForRole(
                            $fish['capture_records'],
                            $role
                        );
                        $message = $this->lineFishMessageBuilder->buildCaptureRecordsCarousel(
                            $captureRecords,
                            $fish['name'],
                            $canAccessLocation
                        );

                        // 回覆訊息
                        $this->lineMessagingClient->replyMessage($replyToken, [$message]);
                    } else {
                        // 沒有捕獲紀錄
                        $this->lineMessagingClient->replyMessage($replyToken, [
                            new \LINE\Clients\MessagingApi\Model\TextMessage([
                                'type' => 'text',
                                'text' => '目前沒有捕獲紀錄。',
                            ]),
                        ]);
                    }
                }
            }

            // 忽略 skip
            if ($action === 'skip') {
                return;
            }

        } catch (\Exception $e) {
            Log::error('LINE Bot handle postback failed', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
            ]);

            // 回覆錯誤訊息
            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '處理請求時發生錯誤，請稍後再試。',
                ]),
            ]);
        }
    }

    /**
     * 處理圖文選單「依篩選條件瀏覽」（food_category 或 tribe）
     */
    protected function handleBrowseByFilter(
        string $replyToken,
        string $filterType,
        string $filterValue,
        int $page,
        string $title,
        bool $canAccessAudio = false
    ): void {
        try {
            $request = Request::create('/prefix/api/fishs/filter', 'GET', [
                'filter_type' => $filterType,
                'filter_value' => $filterValue,
                'page' => $page,
            ]);

            $response = $this->apiFishController->getFishesByFilter($request);
            $data = $response->getData(true);

            $fishes = $data['data'] ?? [];
            $hasMore = $data['has_more'] ?? false;

            // 組裝「下一頁」postback data
            $nextPage = $page + 1;
            $nextPageData = "action=browse_next&type={$filterType}&value={$filterValue}&page={$nextPage}";

            // 部落篩選：卡片只顯示該部落的資料區塊
            // 食用分類篩選：顯示兩個預設部落（iraraley + imowrod）
            $contextTribes = ($filterType === 'tribe') ? [$filterValue] : null;

            $messages = $this->lineFishMessageBuilder->buildFishBrowseCarousel(
                $fishes,
                $hasMore,
                $nextPageData,
                $title,
                $contextTribes,
                $canAccessAudio
            );

            $this->lineMessagingClient->replyMessage($replyToken, $messages);

        } catch (\Exception $e) {
            Log::error('LINE Bot handleBrowseByFilter failed', [
                'filterType' => $filterType,
                'filterValue' => $filterValue,
                'page' => $page,
                'error' => $e->getMessage(),
            ]);

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '載入魚類資料時發生錯誤，請稍後再試。',
                ]),
            ]);
        }
    }

    /**
     * 處理圖文選單「隨機瀏覽」
     */
    protected function handleRandomBrowse(string $replyToken, bool $canAccessAudio = false): void
    {
        try {
            $request = Request::create('/prefix/api/fishs/random', 'GET', ['limit' => 10]);
            $response = $this->apiFishController->getRandomFishes($request);
            $data = $response->getData(true);

            $fishes = $data['data'] ?? [];

            $messages = $this->lineFishMessageBuilder->buildFishBrowseCarousel(
                $fishes,
                false, // 隨機瀏覽沒有「下一頁」概念，每次都重新隨機
                'action=random_browse',
                '隨機瀏覽',
                null,
                $canAccessAudio
            );

            // 額外加入 Quick Reply「再隨機一次」按鈕
            if (! empty($messages)) {
                $messages[0]->setQuickReply([
                    'items' => [
                        [
                            'type' => 'action',
                            'action' => [
                                'type' => 'postback',
                                'label' => '🔄 再隨機一次',
                                'data' => 'action=random_browse',
                                'displayText' => '再隨機一次',
                            ],
                        ],
                    ],
                ]);
            }

            $this->lineMessagingClient->replyMessage($replyToken, $messages);

        } catch (\Exception $e) {
            Log::error('LINE Bot handleRandomBrowse failed', [
                'error' => $e->getMessage(),
            ]);

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '載入隨機魚類時發生錯誤，請稍後再試。',
                ]),
            ]);
        }
    }

    /**
     * 建立魚類記錄（共用方法）
     *
     * @param  string  $userId  LINE 用戶 ID
     * @param  string  $replyToken  回覆 token
     * @param  string|null  $customName  自訂名稱（null = 從 cache 讀取，或使用預設）
     * @param  string|null  $notes  備註（null = 略過）
     */
    private function createFish(string $userId, string $replyToken, ?string $customName, ?string $notes = null): void
    {
        try {
            // 取得批次暫存圖片陣列
            $filenames = Cache::get("line_user_{$userId}_create_fish_images", []);

            if (empty($filenames)) {
                $this->lineMessagingClient->replyMessage($replyToken, [
                    new \LINE\Clients\MessagingApi\Model\TextMessage([
                        'type' => 'text',
                        'text' => '❌ 圖片資料已過期，請重新上傳',
                    ]),
                ]);

                return;
            }

            // 從 cache 讀取捕獲資料
            $captureData = [
                'tribe' => Cache::get("line_user_{$userId}_create_fish_tribe"),
                'location' => Cache::get("line_user_{$userId}_create_fish_location"),
                'capture_method' => Cache::get("line_user_{$userId}_create_fish_capture_method"),
                'capture_date' => Cache::get("line_user_{$userId}_create_fish_capture_date"),
                'notes' => $notes,
            ];

            // 立即清除所有流程狀態，確保即使後續步驟失敗也不殘留
            $this->clearAllCreateFishCache($userId);

            // 委派商業邏輯給 FishService（SRP：Controller 只協調流程）
            $fish = $this->fishService->createFishFromLine($customName, $filenames, $captureData);

            Log::info('LINE Bot fish created successfully', [
                'userId' => $userId,
                'fishId' => $fish->id,
                'fishName' => $fish->name,
                'imageCount' => count($filenames),
            ]);

            // 回覆成功訊息（附第一張圖片預覽）
            $previewUrl = $this->storageService->getUrl('images', $filenames[0]);
            $countNote = count($filenames) > 1 ? '（共 '.count($filenames).' 張圖片）' : '';

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => "✅ 成功新增魚類「{$fish->name}」{$countNote}",
                ]),
                new \LINE\Clients\MessagingApi\Model\ImageMessage([
                    'type' => 'image',
                    'originalContentUrl' => $previewUrl,
                    'previewImageUrl' => $previewUrl,
                ]),
            ]);

        } catch (\Exception $e) {
            // 確保即使建立失敗，也要清除 Cache 狀態避免使用者卡住
            $this->clearAllCreateFishCache($userId);

            Log::error('LINE Bot create fish failed', [
                'userId' => $userId,
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
            ]);

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '❌ 新增魚類失敗，請稍後再試',
                ]),
            ]);
        }
    }

    private function handleKnowledgeNoteInput(string $userId, string $note, string $replyToken): void
    {
        $form = Cache::get($this->knowledgeFormKey($userId), []);

        if (empty($form['fish_id']) || empty($form['locate']) || empty($form['note_type'])) {
            $this->clearLineKnowledgeState($userId);
            $this->replyKnowledgeFlowExpired($replyToken);

            return;
        }

        try {
            $fish = Fish::find($form['fish_id']);

            if (! $fish) {
                throw new \RuntimeException('Fish not found');
            }

            $this->fishNoteService->createForFish($fish, [
                'note' => $note,
                'note_type' => $form['note_type'],
                'locate' => $form['locate'],
            ]);

            $this->clearLineKnowledgeState($userId);

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => "✅ 已成功新增進階知識到「{$fish->name}」\n部落：{$form['locate']}\n分類：{$form['note_type']}",
                ]),
            ]);
        } catch (\Exception $e) {
            $this->clearLineKnowledgeState($userId);

            Log::error('LINE Bot create knowledge failed', [
                'userId' => $userId,
                'fishId' => $form['fish_id'] ?? null,
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
            ]);

            $this->lineMessagingClient->replyMessage($replyToken, [
                new \LINE\Clients\MessagingApi\Model\TextMessage([
                    'type' => 'text',
                    'text' => '❌ 新增進階知識失敗，請稍後再試。',
                ]),
            ]);
        }
    }

    private function replyKnowledgeFlowExpired(string $replyToken): void
    {
        $this->lineMessagingClient->replyMessage($replyToken, [
            new \LINE\Clients\MessagingApi\Model\TextMessage([
                'type' => 'text',
                'text' => '⌛ 進階知識流程已過期，請重新從魚類卡片點選「新增進階知識」。',
            ]),
        ]);
    }

    private function knowledgeProtectedActions(): array
    {
        return [
            'start_add_knowledge',
            'select_knowledge_locate',
            'select_knowledge_note_type',
        ];
    }

    private function knowledgeStateKey(string $userId): string
    {
        return "line_user_{$userId}_knowledge_state";
    }

    private function knowledgeFormKey(string $userId): string
    {
        return "line_user_{$userId}_knowledge_form";
    }

    private function clearLineKnowledgeState(string $userId): void
    {
        Cache::forget($this->knowledgeStateKey($userId));
        Cache::forget($this->knowledgeFormKey($userId));
    }

    private function clearBatchCaptureState(string $userId): void
    {
        $this->lineBatchCaptureFlowService->clearState($userId);
    }

    private function clearAllCreateFishCache(string $userId): void
    {
        $prefix = "line_user_{$userId}_create_fish_";
        foreach (['state', 'images', 'name', 'tribe', 'location', 'capture_method', 'capture_date', 'notes', 'indexed_images'] as $key) {
            Cache::forget("{$prefix}{$key}");
        }
        $this->lineCreateFishFormFlowService->clearState($userId);
    }
}
