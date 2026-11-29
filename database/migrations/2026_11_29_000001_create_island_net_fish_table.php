<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** #243 魚島網袋：角色釣起、還不認得、帶回部落問的魚（最多 3 條，容量由 IslandCharacter::putInNet 把關）。 */
    public function up(): void
    {
        Schema::create('island_net_fish', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('island_character_id')->constrained()->cascadeOnDelete();
            $table->foreignId('fish_id')->constrained('fish')->cascadeOnDelete();
            $table->timestamp('netted_at');
            $table->timestamps();
            // 同一條魚只放一條
            $table->unique(['island_character_id', 'fish_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('island_net_fish');
    }
};
