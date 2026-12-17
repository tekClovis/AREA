import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { ApiProblem } from '../openapi/problem.schemas';
import { ListRunsQueryDto, RunDto, RunPageDto } from './runs.schemas';
import { RunsService } from './runs.service';
import {
  SaveWorkflowDto,
  SetEnabledDto,
  WorkflowDto,
  WorkflowSummaryDto,
} from './workflows.schemas';
import { WorkflowsService } from './workflows.service';

// Another user's workflow is a 404: existence is never confirmed (docs/architecture/api.md §1).
@ApiTags('workflows')
@Controller('workflows')
export class WorkflowsController {
  constructor(
    private readonly workflows: WorkflowsService,
    private readonly runs: RunsService,
  ) {}

  @Get()
  @ZodResponse({ status: 200, type: [WorkflowSummaryDto] })
  listWorkflows(@CurrentUser() user: AuthUser): Promise<WorkflowSummaryDto[]> {
    return this.workflows.list(user.id);
  }

  @Post()
  @ZodResponse({ status: 201, type: WorkflowDto })
  @ApiProblem('validation')
  createWorkflow(
    @CurrentUser() user: AuthUser,
    @Body() body: SaveWorkflowDto,
  ): Promise<WorkflowDto> {
    return this.workflows.create(user.id, body);
  }

  @Get(':id')
  @ZodResponse({ status: 200, type: WorkflowDto })
  @ApiProblem('validation', 'not-found')
  getWorkflow(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<WorkflowDto> {
    return this.workflows.get(user.id, id);
  }

  // Saves a new version.
  @Put(':id')
  @ZodResponse({ status: 200, type: WorkflowDto })
  @ApiProblem('validation', 'not-found')
  updateWorkflow(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveWorkflowDto,
  ): Promise<WorkflowDto> {
    return this.workflows.update(user.id, id, body);
  }

  @Patch(':id')
  @ZodResponse({ status: 200, type: WorkflowDto })
  @ApiProblem('validation', 'not-found')
  setWorkflowEnabled(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SetEnabledDto,
  ): Promise<WorkflowDto> {
    return this.workflows.setEnabled(user.id, id, body.enabled);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiProblem('validation', 'not-found')
  deleteWorkflow(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.workflows.remove(user.id, id);
  }

  // Paginated, newest first (docs/architecture/api.md §6).
  @Get(':id/runs')
  @ZodResponse({ status: 200, type: RunPageDto })
  @ApiProblem('validation', 'not-found')
  listRuns(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListRunsQueryDto,
  ): Promise<RunPageDto> {
    return this.runs.list(user.id, id, query);
  }

  @Get(':id/runs/:runId')
  @ZodResponse({ status: 200, type: RunDto })
  @ApiProblem('validation', 'not-found')
  getRun(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('runId', ParseUUIDPipe) runId: string,
  ): Promise<RunDto> {
    return this.runs.get(user.id, id, runId);
  }
}
