import { useCallback, useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  Archive,
  ArrowLeft,
  BarChart3,
  Bell,
  BellRing,
  ClipboardList,
  Copy,
  FileEdit,
  Globe,
  LayoutTemplate,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  Save,
  Search,
  Settings2,
  Share2,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { FormDesigner } from '#/components/FormDesigner'
import { FormResponsesView } from '#/components/FormResponsesView'
import { ShareModal } from '#/components/ShareModal'
import { formsApi } from '#/lib/api'
import { useBackLayer } from '#/lib/back-intercept'
import { confirmAction, showToast, useDooTask } from '#/lib/dootask'
import { useLocale } from '#/lib/i18n'
import type {
  FormDTO,
  FormField,
  FormSettings,
  FormStatus,
  FormTemplate,
} from '#/lib/types'

export const Route = createFileRoute('/')({
  component: FormsWorkspacePage,
})

type WorkspaceTab = 'design' | 'settings' | 'responses' | 'analytics'

const STATUS_BADGE: Record<FormStatus, { cls: string; labelKey: string }> = {
  draft: { cls: 'bg-fill text-text-2', labelKey: 'statusDraft' },
  published: { cls: 'bg-primary-soft text-primary-text', labelKey: 'statusPublished' },
  paused: { cls: 'bg-warning-soft text-warning-text', labelKey: 'statusPaused' },
  archived: { cls: 'bg-fill text-text-3', labelKey: 'statusArchived' },
}

function FormsWorkspacePage() {
  const { status: hostStatus, hostUser } = useDooTask()
  const { locale, t } = useLocale()

  const [currentUserId, setCurrentUserId] = useState<number | null>(null)
  const [botReady, setBotReady] = useState(false)
  const [forms, setForms] = useState<Array<FormDTO>>([])
  const [templates, setTemplates] = useState<Array<FormTemplate>>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [keyword, setKeyword] = useState('')
  const [showTemplates, setShowTemplates] = useState(false)

  // 当前编辑/查看的表单
  const [activeForm, setActiveForm] = useState<FormDTO | null>(null)
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('design')
  const [draftTitle, setDraftTitle] = useState('')
  const [draftDesc, setDraftDesc] = useState('')
  const [draftFields, setDraftFields] = useState<Array<FormField>>([])
  const [draftSettings, setDraftSettings] = useState<FormSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [shareTarget, setShareTarget] = useState<FormDTO | null>(null)

  useBackLayer(Boolean(activeForm), () => setActiveForm(null), { escape: false })
  useBackLayer(showTemplates, () => setShowTemplates(false))

  const loadForms = useCallback(async () => {
    setLoading(true)
    try {
      const [meRes, listRes, tplRes] = await Promise.all([
        formsApi.getMe().catch(() => null),
        formsApi.listForms({ status: statusFilter, keyword }),
        templates.length === 0
          ? formsApi.listTemplates()
          : Promise.resolve({ items: templates }),
      ])
      if (meRes) {
        setCurrentUserId(meRes.user.userid)
        setBotReady(Boolean(meRes.botReady))
      }
      setForms(listRes.items)
      if (templates.length === 0) setTemplates(tplRes.items)
    } catch (err) {
      await showToast('error', err instanceof Error ? err.message : '加载表单失败')
    } finally {
      setLoading(false)
    }
  }, [statusFilter, keyword, templates])

  const effectiveUserId = currentUserId ?? hostUser?.userid ?? null

  const isSubscribed = (form: FormDTO): boolean => {
    if (!effectiveUserId) return false
    return (form.settings.notifyUserIds ?? []).includes(effectiveUserId)
  }

  const handleToggleSubscription = async (form: FormDTO) => {
    try {
      const res = await formsApi.toggleSubscription(form.id)
      setForms((prev) => prev.map((f) => (f.id === res.form.id ? res.form : f)))
      if (activeForm?.id === res.form.id) {
        setActiveForm(res.form)
        setDraftSettings((prev) =>
          prev ? { ...prev, notifyUserIds: res.notifyUserIds } : prev,
        )
      }
      await showToast(
        'success',
        res.subscribed ? t('subscribedToast') : t('unsubscribedToast'),
      )
    } catch (err) {
      await showToast('error', err instanceof Error ? err.message : '操作失败')
    }
  }

  useEffect(() => {
    if (hostStatus === 'loading') return
    void loadForms()
  }, [hostStatus, loadForms])

  const openFormWorkspace = (form: FormDTO, tab: WorkspaceTab = 'design') => {
    setActiveForm(form)
    setActiveTab(tab)
    setDraftTitle(form.title)
    setDraftDesc(form.description)
    setDraftFields(form.fields)
    setDraftSettings(form.settings)
  }

  const handleCreateBlank = async () => {
    try {
      const res = await formsApi.createForm({
        title: locale === 'en' ? 'Untitled Form' : '未命名表单',
        description: '',
        status: 'draft',
        fields: [
          {
            id: 'f_first',
            type: 'text',
            title: locale === 'en' ? 'Your Name' : '您的姓名',
            required: true,
          },
        ],
      })
      setForms((prev) => [res.form, ...prev])
      openFormWorkspace(res.form, 'design')
    } catch (err) {
      await showToast('error', err instanceof Error ? err.message : '创建失败')
    }
  }

  const handleCreateFromTemplate = async (tpl: FormTemplate) => {
    try {
      const res = await formsApi.createForm({
        templateKey: tpl.key,
        title: locale === 'en' ? tpl.title.en : tpl.title.zh,
        description: locale === 'en' ? tpl.description.en : tpl.description.zh,
      })
      setShowTemplates(false)
      setForms((prev) => [res.form, ...prev])
      openFormWorkspace(res.form, 'design')
      await showToast('success', `${t('useTemplate')}: ${res.form.title}`)
    } catch (err) {
      await showToast('error', err instanceof Error ? err.message : '创建失败')
    }
  }

  const handleSaveForm = async () => {
    if (!activeForm || !draftSettings) return
    setSaving(true)
    try {
      const res = await formsApi.updateForm(activeForm.id, {
        title: draftTitle.trim() || activeForm.title,
        description: draftDesc,
        fields: draftFields,
        settings: draftSettings,
      })
      setActiveForm(res.form)
      setForms((prev) => prev.map((f) => (f.id === res.form.id ? res.form : f)))
      await showToast('success', t('saved'))
    } catch (err) {
      await showToast('error', err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const handleStatusChange = async (form: FormDTO, status: FormStatus) => {
    try {
      const res = await formsApi.updateStatus(form.id, status)
      setForms((prev) => prev.map((f) => (f.id === res.form.id ? res.form : f)))
      if (activeForm?.id === res.form.id) setActiveForm(res.form)
      if (shareTarget?.id === res.form.id) setShareTarget(res.form)
      await showToast('success', t(STATUS_BADGE[status].labelKey))
    } catch (err) {
      await showToast('error', err instanceof Error ? err.message : '状态更新失败')
    }
  }

  const handleDuplicate = async (form: FormDTO) => {
    try {
      const res = await formsApi.duplicateForm(form.id)
      setForms((prev) => [res.form, ...prev])
      await showToast('success', `${t('actionDuplicate')}: ${res.form.title}`)
    } catch (err) {
      await showToast('error', err instanceof Error ? err.message : '复制失败')
    }
  }

  const handleDelete = async (form: FormDTO) => {
    const ok = await confirmAction({
      title: t('actionDelete'),
      content: t('confirmDeleteForm', { title: form.title }),
      okType: 'danger',
    })
    if (!ok) return
    try {
      await formsApi.deleteForm(form.id)
      setForms((prev) => prev.filter((f) => f.id !== form.id))
      if (activeForm?.id === form.id) setActiveForm(null)
      await showToast('success', '已删除')
    } catch (err) {
      await showToast('error', err instanceof Error ? err.message : '删除失败')
    }
  }

  // 表单编辑/统计子视图
  if (activeForm && draftSettings) {
    const badge = STATUS_BADGE[activeForm.status]
    return (
      <div className="min-h-dvh flex flex-col">
        <header className="fm-app-header border-b border-separator bg-surface/90 backdrop-blur sticky top-0 z-30">
          <button
            type="button"
            onClick={() => setActiveForm(null)}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-fill text-text-2 fm-hover-fill shrink-0"
            title={t('backToList')}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="min-w-0 flex-1 flex items-center gap-2">
            <h1 className="text-sm md:text-base font-semibold truncate">
              {draftTitle || activeForm.title}
            </h1>
            <span
              className={`hidden sm:inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium shrink-0 ${badge.cls}`}
            >
              {t(badge.labelKey)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleSubscription(activeForm)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                isSubscribed(activeForm)
                  ? 'bg-primary-soft text-primary-text'
                  : 'bg-fill-button text-foreground fm-hover-fill'
              }`}
              title={isSubscribed(activeForm) ? t('subscribed') : t('subscribe')}
            >
              {isSubscribed(activeForm) ? (
                <BellRing className="h-3.5 w-3.5" />
              ) : (
                <Bell className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {isSubscribed(activeForm) ? t('subscribed') : t('subscribe')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShareTarget(activeForm)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-fill-button px-2.5 text-xs font-medium text-foreground fm-hover-fill"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('actionShare')}</span>
            </button>

            {activeForm.status !== 'published' ? (
              <button
                type="button"
                onClick={() => void handleStatusChange(activeForm, 'published')}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary-soft px-2.5 text-xs font-medium text-primary-text"
              >
                <PlayCircle className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('actionPublish')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStatusChange(activeForm, 'paused')}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-warning-soft px-2.5 text-xs font-medium text-warning-text"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('actionPause')}</span>
              </button>
            )}

            {activeTab === 'design' || activeTab === 'settings' ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveForm()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-medium text-white fm-hover-primary disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? t('saving') : t('save')}
              </button>
            ) : null}
          </div>
        </header>

        {/* 二级 Tab */}
        <div className="border-b border-separator bg-surface px-2.5 sm:px-4 md:px-6">
          <div className="grid grid-cols-4 sm:flex sm:items-center gap-1 py-2">
            {(
              [
                { key: 'design', labelKey: 'tabDesign', icon: FileEdit },
                { key: 'settings', labelKey: 'tabSettings', icon: Settings2 },
                { key: 'responses', labelKey: 'tabResponses', icon: ClipboardList },
                { key: 'analytics', labelKey: 'tabAnalytics', icon: BarChart3 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon
              const active = activeTab === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 rounded-xl px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-primary-soft text-primary-text'
                      : 'text-text-2 fm-hover-fill'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 hidden sm:inline" />
                  <span className="truncate">{t(tab.labelKey)}</span>
                </button>
              )
            })}
          </div>
        </div>

        <main className="flex-1 p-4 md:p-6 max-w-6xl w-full mx-auto fm-safe-bottom">
          {activeTab === 'design' || activeTab === 'settings' ? (
            <FormDesigner
              formId={activeForm.id}
              botReady={botReady}
              onBotReadyChange={setBotReady}
              title={draftTitle}
              description={draftDesc}
              fields={draftFields}
              settings={draftSettings}
              mode={activeTab}
              onTitleChange={setDraftTitle}
              onDescriptionChange={setDraftDesc}
              onFieldsChange={setDraftFields}
              onSettingsChange={setDraftSettings}
            />
          ) : (
            <FormResponsesView form={activeForm} mode={activeTab} />
          )}
        </main>

        <ShareModal
          form={shareTarget}
          onClose={() => setShareTarget(null)}
          onPublish={async (f) => handleStatusChange(f, 'published')}
        />
      </div>
    )
  }

  // 主工作台列表视图
  const statusPills: Array<{ key: string; labelKey: string }> = [
    { key: 'all', labelKey: 'statusAll' },
    { key: 'published', labelKey: 'statusPublished' },
    { key: 'draft', labelKey: 'statusDraft' },
    { key: 'paused', labelKey: 'statusPaused' },
    { key: 'archived', labelKey: 'statusArchived' },
  ]

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="fm-app-header sticky top-0 z-30 bg-canvas/90 backdrop-blur">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand text-white shrink-0">
            <ClipboardList className="h-4.5 w-4.5" />
          </div>
          <h1 className="text-base md:text-lg font-semibold truncate">
            {t('appTitle')}
          </h1>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowTemplates((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-fill-button px-2.5 text-xs font-medium text-foreground fm-hover-fill"
          >
            <LayoutTemplate className="h-3.5 w-3.5 text-primary-text" />
            <span className="hidden sm:inline">{t('fromTemplate')}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCreateBlank()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-medium text-white fm-hover-primary"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('newBlankForm')}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 px-4 md:px-6 pt-2 max-w-6xl w-full mx-auto space-y-4 fm-safe-bottom">
        {/* 搜索与状态筛选 */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {statusPills.map((pill) => {
              const active = statusFilter === pill.key
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setStatusFilter(pill.key)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-brand text-white'
                      : 'bg-block text-text-2 fm-hover-fill'
                  }`}
                >
                  {t(pill.labelKey)}
                </button>
              )
            })}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-3" />
            <input
              type="text"
              className="fm-input with-icon bg-block"
              placeholder={t('searchPlaceholder')}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>
        </div>

        {/* 内置模板快捷面板 */}
        {showTemplates ? (
          <section className="rounded-2xl bg-block p-4 md:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold">
                  <Sparkles className="h-4 w-4 text-primary-text" />
                  <span>{t('templatesTitle')}</span>
                </div>
                <p className="mt-0.5 text-xs text-text-2">
                  {t('templatesSubtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTemplates(false)}
                className="text-xs text-text-2 px-2 py-1 rounded-lg fm-hover-fill"
              >
                收起
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {templates.map((tpl) => (
                <div
                  key={tpl.key}
                  className="flex flex-col justify-between rounded-xl bg-block-2 p-4 space-y-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {locale === 'en' ? tpl.title.en : tpl.title.zh}
                    </div>
                    <p className="mt-1 text-xs text-text-2 line-clamp-3 leading-relaxed">
                      {locale === 'en' ? tpl.description.en : tpl.description.zh}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-separator">
                    <span className="text-[11px] text-text-3">
                      {tpl.fields.length} {t('statsFields')}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCreateFromTemplate(tpl)}
                      className="rounded-lg bg-primary-soft px-2.5 py-1 text-xs font-medium text-primary-text"
                    >
                      {t('useTemplate')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* 表单卡片网格 */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-44 rounded-2xl bg-block animate-pulse" />
            ))}
          </div>
        ) : forms.length === 0 ? (
          <div className="rounded-2xl bg-block p-12 text-center space-y-3">
            <div className="text-sm font-medium text-foreground">
              {t('emptyForms')}
            </div>
            <p className="text-xs text-text-2">{t('emptyFormsHint')}</p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTemplates(true)}
                className="rounded-xl bg-fill-button px-3.5 py-2 text-xs font-medium text-foreground"
              >
                {t('fromTemplate')}
              </button>
              <button
                type="button"
                onClick={() => void handleCreateBlank()}
                className="rounded-xl bg-brand px-3.5 py-2 text-xs font-medium text-white"
              >
                {t('newBlankForm')}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {forms.map((form) => {
              const badge = STATUS_BADGE[form.status]
              return (
                <article
                  key={form.id}
                  className="flex flex-col justify-between rounded-2xl bg-block p-4 md:p-5 space-y-4"
                >
                  <div
                    className="space-y-2 cursor-pointer"
                    onClick={() => openFormWorkspace(form, 'design')}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badge.cls}`}
                      >
                        {t(badge.labelKey)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-text-3">
                        {form.settings.accessMode === 'public' ? (
                          <>
                            <Globe className="h-3 w-3 text-primary-text" />
                            {t('accessPublic')}
                          </>
                        ) : form.settings.accessMode === 'password' ? (
                          <>
                            <Lock className="h-3 w-3 text-warning-text" />
                            {t('accessPassword')}
                          </>
                        ) : (
                          <>
                            <Shield className="h-3 w-3 text-info-text" />
                            {t('accessInternal')}
                          </>
                        )}
                      </span>
                    </div>

                    <h2 className="text-base font-semibold text-foreground line-clamp-1">
                      {form.title}
                    </h2>
                    <p className="text-xs text-text-2 line-clamp-2 min-h-[2.25rem] leading-relaxed">
                      {form.description || '—'}
                    </p>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-separator">
                    <div className="flex items-center justify-between text-xs text-text-2">
                      <span className="font-medium text-foreground tabular-nums">
                        {form.responseCount} {t('responsesUnit')}
                      </span>
                      <span className="text-text-3">
                        {form.fields.length} {t('statsFields')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openFormWorkspace(form, 'design')}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-fill px-2.5 text-xs font-medium text-foreground fm-hover-fill"
                      >
                        <FileEdit className="h-3.5 w-3.5" />
                        {t('actionDesign')}
                      </button>
                      <button
                        type="button"
                        onClick={() => openFormWorkspace(form, 'analytics')}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-fill px-2.5 text-xs font-medium text-foreground fm-hover-fill"
                      >
                        <BarChart3 className="h-3.5 w-3.5" />
                        {t('actionResponses')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShareTarget(form)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary-soft px-2.5 text-xs font-medium text-primary-text"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        {t('actionShare')}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleSubscription(form)}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                          isSubscribed(form)
                            ? 'bg-primary-soft text-primary-text'
                            : 'bg-fill text-text-2 fm-hover-fill'
                        }`}
                        title={isSubscribed(form) ? t('subscribed') : t('subscribe')}
                      >
                        {isSubscribed(form) ? (
                          <BellRing className="h-3.5 w-3.5" />
                        ) : (
                          <Bell className="h-3.5 w-3.5" />
                        )}
                        {isSubscribed(form) ? t('subscribed') : t('subscribe')}
                      </button>

                      <div className="ml-auto flex items-center gap-1">
                        {form.status === 'published' ? (
                          <button
                            type="button"
                            onClick={() => void handleStatusChange(form, 'paused')}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-fill text-text-2 fm-hover-fill"
                            title={t('actionPause')}
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleStatusChange(form, 'published')}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-fill text-primary-text fm-hover-fill"
                            title={t('actionPublish')}
                          >
                            <PlayCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDuplicate(form)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-fill text-text-2 fm-hover-fill"
                          title={t('actionDuplicate')}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        {form.status !== 'archived' ? (
                          <button
                            type="button"
                            onClick={() => void handleStatusChange(form, 'archived')}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-fill text-text-2 fm-hover-fill"
                            title={t('actionArchive')}
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void handleDelete(form)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-danger-soft text-danger-text"
                          title={t('actionDelete')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </main>

      <ShareModal
        form={shareTarget}
        onClose={() => setShareTarget(null)}
        onPublish={async (f) => handleStatusChange(f, 'published')}
      />
    </div>
  )
}
