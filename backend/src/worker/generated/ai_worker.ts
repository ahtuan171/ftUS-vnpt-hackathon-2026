import type * as grpc from '@grpc/grpc-js';
import type { EnumTypeDefinition, MessageTypeDefinition } from '@grpc/proto-loader';

import type { AIUsageMetrics as _bidscale_aiworker_v1_AIUsageMetrics, AIUsageMetrics__Output as _bidscale_aiworker_v1_AIUsageMetrics__Output } from './bidscale/aiworker/v1/AIUsageMetrics.ts';
import type { AIWorkerServiceClient as _bidscale_aiworker_v1_AIWorkerServiceClient, AIWorkerServiceDefinition as _bidscale_aiworker_v1_AIWorkerServiceDefinition } from './bidscale/aiworker/v1/AIWorkerService.ts';
import type { Assignment as _bidscale_aiworker_v1_Assignment, Assignment__Output as _bidscale_aiworker_v1_Assignment__Output } from './bidscale/aiworker/v1/Assignment.ts';
import type { AvailabilityWindow as _bidscale_aiworker_v1_AvailabilityWindow, AvailabilityWindow__Output as _bidscale_aiworker_v1_AvailabilityWindow__Output } from './bidscale/aiworker/v1/AvailabilityWindow.ts';
import type { BidCase as _bidscale_aiworker_v1_BidCase, BidCase__Output as _bidscale_aiworker_v1_BidCase__Output } from './bidscale/aiworker/v1/BidCase.ts';
import type { BoundingBox as _bidscale_aiworker_v1_BoundingBox, BoundingBox__Output as _bidscale_aiworker_v1_BoundingBox__Output } from './bidscale/aiworker/v1/BoundingBox.ts';
import type { Capability as _bidscale_aiworker_v1_Capability, Capability__Output as _bidscale_aiworker_v1_Capability__Output } from './bidscale/aiworker/v1/Capability.ts';
import type { CapabilityAttribute as _bidscale_aiworker_v1_CapabilityAttribute, CapabilityAttribute__Output as _bidscale_aiworker_v1_CapabilityAttribute__Output } from './bidscale/aiworker/v1/CapabilityAttribute.ts';
import type { ClusterItem as _bidscale_aiworker_v1_ClusterItem, ClusterItem__Output as _bidscale_aiworker_v1_ClusterItem__Output } from './bidscale/aiworker/v1/ClusterItem.ts';
import type { ClusterMember as _bidscale_aiworker_v1_ClusterMember, ClusterMember__Output as _bidscale_aiworker_v1_ClusterMember__Output } from './bidscale/aiworker/v1/ClusterMember.ts';
import type { ClusterRequirementsRequest as _bidscale_aiworker_v1_ClusterRequirementsRequest, ClusterRequirementsRequest__Output as _bidscale_aiworker_v1_ClusterRequirementsRequest__Output } from './bidscale/aiworker/v1/ClusterRequirementsRequest.ts';
import type { ClusterRequirementsResponse as _bidscale_aiworker_v1_ClusterRequirementsResponse, ClusterRequirementsResponse__Output as _bidscale_aiworker_v1_ClusterRequirementsResponse__Output } from './bidscale/aiworker/v1/ClusterRequirementsResponse.ts';
import type { Constraint as _bidscale_aiworker_v1_Constraint, Constraint__Output as _bidscale_aiworker_v1_Constraint__Output } from './bidscale/aiworker/v1/Constraint.ts';
import type { Employee as _bidscale_aiworker_v1_Employee, Employee__Output as _bidscale_aiworker_v1_Employee__Output } from './bidscale/aiworker/v1/Employee.ts';
import type { EmployeeSkill as _bidscale_aiworker_v1_EmployeeSkill, EmployeeSkill__Output as _bidscale_aiworker_v1_EmployeeSkill__Output } from './bidscale/aiworker/v1/EmployeeSkill.ts';
import type { ExcludedBidCase as _bidscale_aiworker_v1_ExcludedBidCase, ExcludedBidCase__Output as _bidscale_aiworker_v1_ExcludedBidCase__Output } from './bidscale/aiworker/v1/ExcludedBidCase.ts';
import type { ExtractRequirementsRequest as _bidscale_aiworker_v1_ExtractRequirementsRequest, ExtractRequirementsRequest__Output as _bidscale_aiworker_v1_ExtractRequirementsRequest__Output } from './bidscale/aiworker/v1/ExtractRequirementsRequest.ts';
import type { ExtractRequirementsResponse as _bidscale_aiworker_v1_ExtractRequirementsResponse, ExtractRequirementsResponse__Output as _bidscale_aiworker_v1_ExtractRequirementsResponse__Output } from './bidscale/aiworker/v1/ExtractRequirementsResponse.ts';
import type { JobMetadata as _bidscale_aiworker_v1_JobMetadata, JobMetadata__Output as _bidscale_aiworker_v1_JobMetadata__Output } from './bidscale/aiworker/v1/JobMetadata.ts';
import type { MatchCandidate as _bidscale_aiworker_v1_MatchCandidate, MatchCandidate__Output as _bidscale_aiworker_v1_MatchCandidate__Output } from './bidscale/aiworker/v1/MatchCandidate.ts';
import type { MatchCapabilitiesRequest as _bidscale_aiworker_v1_MatchCapabilitiesRequest, MatchCapabilitiesRequest__Output as _bidscale_aiworker_v1_MatchCapabilitiesRequest__Output } from './bidscale/aiworker/v1/MatchCapabilitiesRequest.ts';
import type { MatchCapabilitiesResponse as _bidscale_aiworker_v1_MatchCapabilitiesResponse, MatchCapabilitiesResponse__Output as _bidscale_aiworker_v1_MatchCapabilitiesResponse__Output } from './bidscale/aiworker/v1/MatchCapabilitiesResponse.ts';
import type { OptimizePortfolioRequest as _bidscale_aiworker_v1_OptimizePortfolioRequest, OptimizePortfolioRequest__Output as _bidscale_aiworker_v1_OptimizePortfolioRequest__Output } from './bidscale/aiworker/v1/OptimizePortfolioRequest.ts';
import type { OptimizePortfolioResponse as _bidscale_aiworker_v1_OptimizePortfolioResponse, OptimizePortfolioResponse__Output as _bidscale_aiworker_v1_OptimizePortfolioResponse__Output } from './bidscale/aiworker/v1/OptimizePortfolioResponse.ts';
import type { PageText as _bidscale_aiworker_v1_PageText, PageText__Output as _bidscale_aiworker_v1_PageText__Output } from './bidscale/aiworker/v1/PageText.ts';
import type { PageTexts as _bidscale_aiworker_v1_PageTexts, PageTexts__Output as _bidscale_aiworker_v1_PageTexts__Output } from './bidscale/aiworker/v1/PageTexts.ts';
import type { Requirement as _bidscale_aiworker_v1_Requirement, Requirement__Output as _bidscale_aiworker_v1_Requirement__Output } from './bidscale/aiworker/v1/Requirement.ts';
import type { RequirementCluster as _bidscale_aiworker_v1_RequirementCluster, RequirementCluster__Output as _bidscale_aiworker_v1_RequirementCluster__Output } from './bidscale/aiworker/v1/RequirementCluster.ts';
import type { RequirementDraft as _bidscale_aiworker_v1_RequirementDraft, RequirementDraft__Output as _bidscale_aiworker_v1_RequirementDraft__Output } from './bidscale/aiworker/v1/RequirementDraft.ts';
import type { SkillRequirement as _bidscale_aiworker_v1_SkillRequirement, SkillRequirement__Output as _bidscale_aiworker_v1_SkillRequirement__Output } from './bidscale/aiworker/v1/SkillRequirement.ts';
import type { SkillShortage as _bidscale_aiworker_v1_SkillShortage, SkillShortage__Output as _bidscale_aiworker_v1_SkillShortage__Output } from './bidscale/aiworker/v1/SkillShortage.ts';
import type { Task as _bidscale_aiworker_v1_Task, Task__Output as _bidscale_aiworker_v1_Task__Output } from './bidscale/aiworker/v1/Task.ts';
import type { TaskUse as _bidscale_aiworker_v1_TaskUse, TaskUse__Output as _bidscale_aiworker_v1_TaskUse__Output } from './bidscale/aiworker/v1/TaskUse.ts';
import type { WindowMinutes as _bidscale_aiworker_v1_WindowMinutes, WindowMinutes__Output as _bidscale_aiworker_v1_WindowMinutes__Output } from './bidscale/aiworker/v1/WindowMinutes.ts';

type SubtypeConstructor<Constructor extends new (...args: any) => any, Subtype> = {
  new(...args: ConstructorParameters<Constructor>): Subtype;
};

export interface ProtoGrpcType {
  bidscale: {
    aiworker: {
      v1: {
        AIUsageMetrics: MessageTypeDefinition<_bidscale_aiworker_v1_AIUsageMetrics, _bidscale_aiworker_v1_AIUsageMetrics__Output>
        AIWorkerService: SubtypeConstructor<typeof grpc.Client, _bidscale_aiworker_v1_AIWorkerServiceClient> & { service: _bidscale_aiworker_v1_AIWorkerServiceDefinition }
        Assignment: MessageTypeDefinition<_bidscale_aiworker_v1_Assignment, _bidscale_aiworker_v1_Assignment__Output>
        AvailabilityWindow: MessageTypeDefinition<_bidscale_aiworker_v1_AvailabilityWindow, _bidscale_aiworker_v1_AvailabilityWindow__Output>
        BidCase: MessageTypeDefinition<_bidscale_aiworker_v1_BidCase, _bidscale_aiworker_v1_BidCase__Output>
        BoundingBox: MessageTypeDefinition<_bidscale_aiworker_v1_BoundingBox, _bidscale_aiworker_v1_BoundingBox__Output>
        Capability: MessageTypeDefinition<_bidscale_aiworker_v1_Capability, _bidscale_aiworker_v1_Capability__Output>
        CapabilityAttribute: MessageTypeDefinition<_bidscale_aiworker_v1_CapabilityAttribute, _bidscale_aiworker_v1_CapabilityAttribute__Output>
        ClusterItem: MessageTypeDefinition<_bidscale_aiworker_v1_ClusterItem, _bidscale_aiworker_v1_ClusterItem__Output>
        ClusterMember: MessageTypeDefinition<_bidscale_aiworker_v1_ClusterMember, _bidscale_aiworker_v1_ClusterMember__Output>
        ClusterRequirementsRequest: MessageTypeDefinition<_bidscale_aiworker_v1_ClusterRequirementsRequest, _bidscale_aiworker_v1_ClusterRequirementsRequest__Output>
        ClusterRequirementsResponse: MessageTypeDefinition<_bidscale_aiworker_v1_ClusterRequirementsResponse, _bidscale_aiworker_v1_ClusterRequirementsResponse__Output>
        Constraint: MessageTypeDefinition<_bidscale_aiworker_v1_Constraint, _bidscale_aiworker_v1_Constraint__Output>
        ConstraintOperator: EnumTypeDefinition
        Employee: MessageTypeDefinition<_bidscale_aiworker_v1_Employee, _bidscale_aiworker_v1_Employee__Output>
        EmployeeSkill: MessageTypeDefinition<_bidscale_aiworker_v1_EmployeeSkill, _bidscale_aiworker_v1_EmployeeSkill__Output>
        ExcludedBidCase: MessageTypeDefinition<_bidscale_aiworker_v1_ExcludedBidCase, _bidscale_aiworker_v1_ExcludedBidCase__Output>
        ExtractRequirementsRequest: MessageTypeDefinition<_bidscale_aiworker_v1_ExtractRequirementsRequest, _bidscale_aiworker_v1_ExtractRequirementsRequest__Output>
        ExtractRequirementsResponse: MessageTypeDefinition<_bidscale_aiworker_v1_ExtractRequirementsResponse, _bidscale_aiworker_v1_ExtractRequirementsResponse__Output>
        JobMetadata: MessageTypeDefinition<_bidscale_aiworker_v1_JobMetadata, _bidscale_aiworker_v1_JobMetadata__Output>
        MandatoryStatus: EnumTypeDefinition
        MatchCandidate: MessageTypeDefinition<_bidscale_aiworker_v1_MatchCandidate, _bidscale_aiworker_v1_MatchCandidate__Output>
        MatchCapabilitiesRequest: MessageTypeDefinition<_bidscale_aiworker_v1_MatchCapabilitiesRequest, _bidscale_aiworker_v1_MatchCapabilitiesRequest__Output>
        MatchCapabilitiesResponse: MessageTypeDefinition<_bidscale_aiworker_v1_MatchCapabilitiesResponse, _bidscale_aiworker_v1_MatchCapabilitiesResponse__Output>
        OptimizePortfolioRequest: MessageTypeDefinition<_bidscale_aiworker_v1_OptimizePortfolioRequest, _bidscale_aiworker_v1_OptimizePortfolioRequest__Output>
        OptimizePortfolioResponse: MessageTypeDefinition<_bidscale_aiworker_v1_OptimizePortfolioResponse, _bidscale_aiworker_v1_OptimizePortfolioResponse__Output>
        PageText: MessageTypeDefinition<_bidscale_aiworker_v1_PageText, _bidscale_aiworker_v1_PageText__Output>
        PageTexts: MessageTypeDefinition<_bidscale_aiworker_v1_PageTexts, _bidscale_aiworker_v1_PageTexts__Output>
        Requirement: MessageTypeDefinition<_bidscale_aiworker_v1_Requirement, _bidscale_aiworker_v1_Requirement__Output>
        RequirementCategory: EnumTypeDefinition
        RequirementCluster: MessageTypeDefinition<_bidscale_aiworker_v1_RequirementCluster, _bidscale_aiworker_v1_RequirementCluster__Output>
        RequirementDraft: MessageTypeDefinition<_bidscale_aiworker_v1_RequirementDraft, _bidscale_aiworker_v1_RequirementDraft__Output>
        SkillRequirement: MessageTypeDefinition<_bidscale_aiworker_v1_SkillRequirement, _bidscale_aiworker_v1_SkillRequirement__Output>
        SkillShortage: MessageTypeDefinition<_bidscale_aiworker_v1_SkillShortage, _bidscale_aiworker_v1_SkillShortage__Output>
        SolverStatus: EnumTypeDefinition
        Task: MessageTypeDefinition<_bidscale_aiworker_v1_Task, _bidscale_aiworker_v1_Task__Output>
        TaskUse: MessageTypeDefinition<_bidscale_aiworker_v1_TaskUse, _bidscale_aiworker_v1_TaskUse__Output>
        WindowMinutes: MessageTypeDefinition<_bidscale_aiworker_v1_WindowMinutes, _bidscale_aiworker_v1_WindowMinutes__Output>
      }
    }
  }
}

