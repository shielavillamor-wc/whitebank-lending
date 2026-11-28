import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ALL_ROLES } from '@whitebank/core';
import { Repository } from 'typeorm';
import { Roles } from '../common/roles.decorator';
import { LoanProduct } from '../database/entities';

export function toProductView(p: LoanProduct) {
  return {
    code: p.code,
    name: p.name,
    minAmountCentavos: p.minAmountCentavos.toString(),
    maxAmountCentavos: p.maxAmountCentavos.toString(),
    minTenorMonths: p.minTenorMonths,
    maxTenorMonths: p.maxTenorMonths,
    autoApprovalLimitCentavos: p.autoApprovalLimitCentavos.toString(),
    monthlyRatePctByGrade: p.rateByGrade,
    configVersion: p.configVersion,
  };
}

@Controller('products')
@Roles(...ALL_ROLES)
export class ProductsController {
  constructor(@InjectRepository(LoanProduct) private readonly products: Repository<LoanProduct>) {}

  @Get()
  async list() {
    return (await this.products.find({ order: { code: 'ASC' } })).map(toProductView);
  }

  @Get(':code')
  async get(@Param('code') code: string) {
    const p = await this.products.findOneBy({ code });
    if (!p) throw new NotFoundException(`Loan product ${code} not found`);
    return toProductView(p);
  }
}
