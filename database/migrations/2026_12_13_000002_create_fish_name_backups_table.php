<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fish_name_backups', function (Blueprint $table) {
            $table->id();
            $table->foreignId('fish_id')->constrained('fish')->cascadeOnDelete();
            // 備份當下的 fish.name 與全部部落名稱（[{tribe, name}]）；不含錄音
            $table->string('fish_name')->nullable();
            $table->json('tribe_names');
            $table->unsignedBigInteger('created_by')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['fish_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fish_name_backups');
    }
};
