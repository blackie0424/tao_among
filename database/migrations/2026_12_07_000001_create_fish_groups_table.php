<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fish_groups', function (Blueprint $table) {
            $table->id();
            $table->string('name', 50);
            // 前後空白去掉、轉小寫；不分大小寫的重名由這個唯一索引在資料庫層把關
            $table->string('name_key', 100)->unique();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fish_groups');
    }
};
