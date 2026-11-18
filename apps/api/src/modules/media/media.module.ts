import { Module } from '@nestjs/common';
import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';
import { VideoPipelineService } from './video-pipeline.service.js';

@Module({
  controllers: [MediaController],
  providers: [MediaService, VideoPipelineService],
  exports: [MediaService, VideoPipelineService],
})
export class MediaModule {}
