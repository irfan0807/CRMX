"use strict";
/**
 * Workflow Engine Package
 * Enterprise approval workflow system
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_WORKFLOWS = exports.WorkflowCreateRequestSchema = exports.ApprovalRequestSchema = exports.ApproverResolver = exports.ConditionBuilder = exports.ConditionEvaluator = exports.WorkflowEngine = void 0;
var engine_1 = require("./engine");
Object.defineProperty(exports, "WorkflowEngine", { enumerable: true, get: function () { return engine_1.WorkflowEngine; } });
var evaluator_1 = require("./evaluator");
Object.defineProperty(exports, "ConditionEvaluator", { enumerable: true, get: function () { return evaluator_1.ConditionEvaluator; } });
Object.defineProperty(exports, "ConditionBuilder", { enumerable: true, get: function () { return evaluator_1.ConditionBuilder; } });
var resolver_1 = require("./resolver");
Object.defineProperty(exports, "ApproverResolver", { enumerable: true, get: function () { return resolver_1.ApproverResolver; } });
var types_1 = require("./types");
// Schemas
Object.defineProperty(exports, "ApprovalRequestSchema", { enumerable: true, get: function () { return types_1.ApprovalRequestSchema; } });
Object.defineProperty(exports, "WorkflowCreateRequestSchema", { enumerable: true, get: function () { return types_1.WorkflowCreateRequestSchema; } });
// Defaults
Object.defineProperty(exports, "DEFAULT_WORKFLOWS", { enumerable: true, get: function () { return types_1.DEFAULT_WORKFLOWS; } });
// Re-export default
const engine_2 = require("./engine");
exports.default = engine_2.WorkflowEngine;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5kZXguanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi9zcmMvaW5kZXgudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7R0FHRzs7O0FBRUgsbUNBQXVHO0FBQTlGLHdHQUFBLGNBQWMsT0FBQTtBQUN2Qix5Q0FBbUU7QUFBMUQsK0dBQUEsa0JBQWtCLE9BQUE7QUFBRSw2R0FBQSxnQkFBZ0IsT0FBQTtBQUM3Qyx1Q0FBMEg7QUFBakgsNEdBQUEsZ0JBQWdCLE9BQUE7QUFFekIsaUNBb0NpQjtBQU5mLFVBQVU7QUFDViw4R0FBQSxxQkFBcUIsT0FBQTtBQUNyQixvSEFBQSwyQkFBMkIsT0FBQTtBQUUzQixXQUFXO0FBQ1gsMEdBQUEsaUJBQWlCLE9BQUE7QUFHbkIsb0JBQW9CO0FBQ3BCLHFDQUEwQztBQUMxQyxrQkFBZSx1QkFBYyxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBXb3JrZmxvdyBFbmdpbmUgUGFja2FnZVxuICogRW50ZXJwcmlzZSBhcHByb3ZhbCB3b3JrZmxvdyBzeXN0ZW1cbiAqL1xuXG5leHBvcnQgeyBXb3JrZmxvd0VuZ2luZSwgdHlwZSBXb3JrZmxvd0VuZ2luZURlcGVuZGVuY2llcywgdHlwZSBXb3JrZmxvd0VuZ2luZU9wdGlvbnMgfSBmcm9tICcuL2VuZ2luZSc7XG5leHBvcnQgeyBDb25kaXRpb25FdmFsdWF0b3IsIENvbmRpdGlvbkJ1aWxkZXIgfSBmcm9tICcuL2V2YWx1YXRvcic7XG5leHBvcnQgeyBBcHByb3ZlclJlc29sdmVyLCB0eXBlIEFwcHJvdmVyUmVzb2x2ZXJEZXBlbmRlbmNpZXMsIHR5cGUgT3JnYW5pemF0aW9uQ29udGV4dCwgdHlwZSBVc2VySW5mbyB9IGZyb20gJy4vcmVzb2x2ZXInO1xuXG5leHBvcnQge1xuICAvLyBTdGF0dXMgYW5kIHR5cGVzXG4gIHR5cGUgV29ya2Zsb3dTdGF0dXMsXG4gIHR5cGUgQXBwcm92YWxBY3Rpb24sXG4gIHR5cGUgQXBwcm92ZXJUeXBlLFxuICB0eXBlIFdvcmtmbG93VHlwZSxcbiAgdHlwZSBDb25kaXRpb25PcGVyYXRvcixcbiAgXG4gIC8vIFdvcmtmbG93IGRlZmluaXRpb25cbiAgdHlwZSBXb3JrZmxvd0RlZmluaXRpb24sXG4gIHR5cGUgV29ya2Zsb3dTdGVwLFxuICB0eXBlIEFwcHJvdmVyQ29uZmlnLFxuICB0eXBlIFN0ZXBDb25kaXRpb24sXG4gIHR5cGUgV29ya2Zsb3dDb25kaXRpb24sXG4gIHR5cGUgRXNjYWxhdGlvbkNvbmZpZyxcbiAgdHlwZSBBdXRvQXBwcm92YWxSdWxlLFxuICB0eXBlIE5vdGlmaWNhdGlvbkNvbmZpZyxcbiAgdHlwZSBXb3JrZmxvd1NldHRpbmdzLFxuICBcbiAgLy8gV29ya2Zsb3cgaW5zdGFuY2VcbiAgdHlwZSBXb3JrZmxvd0luc3RhbmNlLFxuICB0eXBlIEFwcHJvdmFsUmVjb3JkLFxuICB0eXBlIFBlbmRpbmdBcHByb3ZlcixcbiAgXG4gIC8vIEFjdGlvbnNcbiAgdHlwZSBBcHByb3ZhbFJlcXVlc3QsXG4gIHR5cGUgV29ya2Zsb3dDcmVhdGVSZXF1ZXN0LFxuICB0eXBlIFdvcmtmbG93UmVzdWx0LFxuICB0eXBlIFdvcmtmbG93RXZlbnQsXG4gIFxuICAvLyBTY2hlbWFzXG4gIEFwcHJvdmFsUmVxdWVzdFNjaGVtYSxcbiAgV29ya2Zsb3dDcmVhdGVSZXF1ZXN0U2NoZW1hLFxuICBcbiAgLy8gRGVmYXVsdHNcbiAgREVGQVVMVF9XT1JLRkxPV1MsXG59IGZyb20gJy4vdHlwZXMnO1xuXG4vLyBSZS1leHBvcnQgZGVmYXVsdFxuaW1wb3J0IHsgV29ya2Zsb3dFbmdpbmUgfSBmcm9tICcuL2VuZ2luZSc7XG5leHBvcnQgZGVmYXVsdCBXb3JrZmxvd0VuZ2luZTtcbiJdfQ==