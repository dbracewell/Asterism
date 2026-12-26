"""Model registry for the declarative :class:`~asterism.db.base_model.Base`.

Importing this module pulls in every domain model so that ``Base.metadata``
contains the complete table set. Migrations (autogenerate and the schema
parity test) and tests that call ``Base.metadata.create_all`` must import from
here rather than from a single domain, otherwise tables for unimported domains
would be silently skipped.

The imports are side-effect only; the ``noqa: F401`` markers are intentional.
"""

from asterism.domains.account_invites.models import AccountInviteModel  # noqa: F401
from asterism.domains.agent.models import (  # noqa: F401
    AgentProfileModel,
    GeneralSubAgentModel,
    SubAgentTraceModel,
)
from asterism.domains.canvas.models import CanvasItemModel, CanvasVersionModel  # noqa: F401
from asterism.domains.chat.compaction_models import ChatCompactionModel  # noqa: F401
from asterism.domains.chat.draft_models import ChatDraftFileModel, ChatDraftModel, ChatSendReceiptModel  # noqa: F401
from asterism.domains.chat.execution_models import ChatExecutionModel  # noqa: F401
from asterism.domains.chat.models import ChatFileModel, ChatModel, MessageModel  # noqa: F401
from asterism.domains.chatgpt.models import (  # noqa: F401
    ChatGPTAuthorizationModel,
    ChatGPTConnectionModel,
    ChatGPTHostModel,
)
from asterism.domains.classes.models import (  # noqa: F401
    ClassInviteModel,
    ClassMemberModel,
    ClassModel,
    EducatorRequestModel,
)
from asterism.domains.courses.models import (  # noqa: F401
    CourseCopyItemModel,
    CourseCopyModel,
    CourseFileModel,
    CourseVersionModel,
)
from asterism.domains.data_export.models import DataExportModel  # noqa: F401
from asterism.domains.files.models import UserFileModel  # noqa: F401
from asterism.domains.groups.models import GroupModel  # noqa: F401
from asterism.domains.image_generation.models import ImageGenerationModel  # noqa: F401
from asterism.domains.knowledge.models import (  # noqa: F401
    FileKnowledgeArtifactModel,
    FileKnowledgeExtractionModel,
)
from asterism.domains.memory.models import (  # noqa: F401
    MemoryModel,
    MemoryProposalEventModel,
    MemoryProposalModel,
    MessageMemoryModel,
)
from asterism.domains.packs.models import PackImportItemModel, PackImportModel  # noqa: F401
from asterism.domains.projects.models import ProjectFileModel, ProjectModel, ProjectSubAgentModel  # noqa: F401
from asterism.domains.prompt_templates.models import PromptTemplateModel  # noqa: F401
from asterism.domains.reflections.models import ReflectionModel  # noqa: F401
from asterism.domains.settings.models import (  # noqa: F401
    ApplicationSettingsModel,
    LLMModel,
    ProviderModel,
    UserSettingModel,
)
from asterism.domains.skills.models import AgentSkillModel, SkillModel  # noqa: F401
from asterism.domains.study.models import (  # noqa: F401
    StudyCardModel,
    StudyDeckModel,
    StudyNoteModel,
    StudyQuizAnswerModel,
    StudyQuizAttemptModel,
    StudyQuizModel,
    StudyQuizQuestionModel,
    StudyReviewLogModel,
)
from asterism.domains.usage.models import UsageRecordModel  # noqa: F401
from asterism.domains.user.models import AccountDeletionRequestModel, DeletedUserModel, UserModel  # noqa: F401

from .base_model import Base  # noqa: F401
