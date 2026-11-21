import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CloudinaryImages } from '../../platform/storage/cloudinary-images.js';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, type AuthUser } from '../identity/decorators.js';
import {
  CreateUploadDto,
  PartUrlsDto,
  RefreshUploadDto,
  SignImageDto,
  StorageEventDto,
} from './media.dto.js';
import { MediaService } from './media.service.js';

@ApiTags('media')
@Controller('media')
export class MediaController {
  constructor(
    private readonly media: MediaService,
    private readonly images: CloudinaryImages,
  ) {}

  /** Signed parameters for one direct upload to Cloudinary (product photo, profile photo or shop logo). */
  @Post('images/sign')
  @HttpCode(200)
  signImage(@CurrentUser() user: AuthUser, @Body() dto: SignImageDto) {
    if (dto.purpose === 'banner' && !user.roles.includes('admin')) throw new ForbiddenException();
    return this.images.sign(user.id, dto.purpose);
  }

  /** Start a clip upload: returns the on-screen proof code and a presigned PUT URL. */
  @Post('uploads')
  createUpload(@CurrentUser() user: AuthUser, @Body() dto: CreateUploadDto) {
    return this.media.createUpload(user, dto);
  }

  /** New PUT URL for a session whose URL expired before the background upload ran. */
  @Post('uploads/:id/url')
  @HttpCode(200)
  refresh(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RefreshUploadDto,
  ) {
    return this.media.refreshUploadUrl(user, id, dto.contentType);
  }

  /** Resumable upload: open or resume a multipart upload (lists the parts already stored). */
  @Post('uploads/:id/multipart')
  @HttpCode(200)
  startResumable(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.startResumable(user, id);
  }

  @Post('uploads/:id/multipart/parts')
  @HttpCode(200)
  partUrls(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PartUrlsDto) {
    return this.media.partUrls(user, id, dto.partNumbers);
  }

  @Post('uploads/:id/multipart/complete')
  @HttpCode(200)
  completeResumable(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.completeResumable(user, id);
  }

  @Post('uploads/:id/complete')
  @HttpCode(200)
  complete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.complete(user, id);
  }

  @Get(':id')
  status(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.status(user, id);
  }

  @ApiExcludeEndpoint()
  @Public()
  @Post('storage-events')
  @HttpCode(202)
  storageEvent(@Headers('x-pikzu-webhook-secret') secret: string | undefined, @Body() dto: StorageEventDto) {
    return this.media.handleStorageEvent(secret, dto.key ?? dto.object?.key);
  }
}
