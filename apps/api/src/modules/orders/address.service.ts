import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaClient, type Address } from '@pikzu/db';
import { FieldCipher } from '../../platform/crypto/field-cipher.js';
import type { AuthUser } from '../identity/decorators.js';
import type { CreateAddressDto, UpdateAddressDto } from './orders.dto.js';

export interface AddressView {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  province: number;
  district: string;
  municipality: string;
  ward: number;
  tole: string;
  landmark: string;
  isDefault: boolean;
}

const MAX_ADDRESSES = 10;

@Injectable()
export class AddressService {
  constructor(
    private readonly db: PrismaClient,
    private readonly cipher: FieldCipher,
  ) {}

  async create(user: AuthUser, dto: CreateAddressDto): Promise<AddressView> {
    const count = await this.db.address.count({ where: { userId: user.id } });
    const isDefault = dto.isDefault || count === 0;
    const address = await this.db.$transaction(async (tx) => {
      if (isDefault) await tx.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
      if (count >= MAX_ADDRESSES) {
        const oldest = await tx.address.findFirst({
          where: { userId: user.id, isDefault: false },
          orderBy: { createdAt: 'asc' },
        });
        if (oldest) await tx.address.delete({ where: { id: oldest.id } });
      }
      return tx.address.create({
        data: {
          userId: user.id,
          label: dto.label,
          recipientNameEnc: this.cipher.encrypt(dto.recipientName, 'addresses.recipient_name'),
          phoneEnc: this.cipher.encrypt(dto.phone, 'addresses.phone'),
          province: dto.province,
          district: dto.district,
          municipality: dto.municipality,
          ward: dto.ward,
          toleEnc: this.cipher.encrypt(dto.tole, 'addresses.tole'),
          landmarkEnc: this.cipher.encrypt(dto.landmark, 'addresses.landmark'),
          isDefault,
        },
      });
    });
    return this.view(address);
  }

  /** Only the owner's own address; placed orders keep their snapshot, so edits never rewrite history. */
  async update(user: AuthUser, id: string, dto: UpdateAddressDto): Promise<AddressView> {
    const address = await this.db.$transaction(async (tx) => {
      const row = await tx.address.findFirst({ where: { id, userId: user.id } });
      if (!row) throw new NotFoundException({ message: 'Address not found', code: 'ADDRESS_NOT_FOUND' });
      if (dto.isDefault)
        await tx.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
      return tx.address.update({
        where: { id: row.id },
        data: {
          label: dto.label,
          recipientNameEnc: this.cipher.encrypt(dto.recipientName, 'addresses.recipient_name'),
          phoneEnc: this.cipher.encrypt(dto.phone, 'addresses.phone'),
          province: dto.province,
          district: dto.district,
          municipality: dto.municipality,
          ward: dto.ward,
          toleEnc: this.cipher.encrypt(dto.tole, 'addresses.tole'),
          landmarkEnc: this.cipher.encrypt(dto.landmark, 'addresses.landmark'),
          isDefault: row.isDefault || dto.isDefault,
        },
      });
    });
    return this.view(address);
  }

  async list(user: AuthUser): Promise<AddressView[]> {
    const rows = await this.db.address.findMany({
      where: { userId: user.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map((r) => this.view(r));
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const { count } = await this.db.address.deleteMany({ where: { id, userId: user.id } });
    if (!count) throw new NotFoundException();
  }

  async owned(user: AuthUser, id: string): Promise<AddressView> {
    const row = await this.db.address.findFirst({ where: { id, userId: user.id } });
    if (!row) throw new NotFoundException({ message: 'Address not found', code: 'ADDRESS_NOT_FOUND' });
    return this.view(row);
  }

  view(row: Address): AddressView {
    return {
      id: row.id,
      label: row.label,
      recipientName: this.cipher.decrypt(row.recipientNameEnc, 'addresses.recipient_name'),
      phone: this.cipher.decrypt(row.phoneEnc, 'addresses.phone'),
      province: row.province,
      district: row.district,
      municipality: row.municipality,
      ward: row.ward,
      tole: this.cipher.decrypt(row.toleEnc, 'addresses.tole'),
      landmark: this.cipher.decrypt(row.landmarkEnc, 'addresses.landmark'),
      isDefault: row.isDefault,
    };
  }
}
