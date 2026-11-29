import { Body, Controller, Get, NotFoundException, Param, Put } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ALL_ROLES, Role } from '@whitebank/core';
import { IsIn } from 'class-validator';
import { CurrentUser } from '../auth/current-user';
import { Roles } from '../common/roles.decorator';
import { StaffUser } from '../database/entities';
import { ValidationFailedException } from '../common/problem-details';
import { allowedModes, isSimulatedService, SIMULATED_SERVICES, SimulatorControl, SIMULATOR_MODES } from './simulator-control.service';
import type { SimulatorMode } from './simulator-control.service';

export class SetSimulatorModeDto {
  @IsIn(SIMULATOR_MODES, { message: `mode must be one of ${SIMULATOR_MODES.join(', ')}` })
  mode!: SimulatorMode;
}

/** Demo-only failure toggles for the SIMULATED providers (spec "Failure toggles"). */
@Controller('simulators')
@Roles(...ALL_ROLES)
export class SimulatorsController {
  constructor(
    private readonly control: SimulatorControl,
    private readonly config: ConfigService,
  ) {}

  private ensureEnabled() {
    if (!this.config.get<boolean>('SIMULATOR_CONTROLS_ENABLED')) throw new NotFoundException('Simulator controls are not available.');
  }

  @Get()
  list() {
    this.ensureEnabled();
    return this.control.list();
  }

  /** Compliance is read-only (owner decision): it can list modes but not change them. */
  @Put(':service')
  @Roles(Role.LOAN_OFFICER, Role.APPROVER, Role.LOAN_OPERATIONS, Role.LOAN_OPS_SUPERVISOR)
  set(@Param('service') service: string, @Body() body: SetSimulatorModeDto, @CurrentUser() user: StaffUser) {
    this.ensureEnabled();
    if (!isSimulatedService(service)) throw new NotFoundException(`Unknown simulator "${service}".`);
    if (!allowedModes(service).includes(body.mode)) {
      throw new ValidationFailedException([{ field: 'mode', message: `${service} supports ${allowedModes(service).join(', ')}.` }]);
    }
    this.control.set(service, body.mode, `${user.username} (${user.role})`);
    return { service, provider: SIMULATED_SERVICES[service], mode: this.control.mode(service), simulated: true };
  }
}
