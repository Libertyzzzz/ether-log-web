<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import {
  BellRing,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  Dices,
  Flame,
  Heart,
  ImagePlus,
  KeyRound,
  Lock,
  MessageSquare,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-vue-next'
import {
  createChefDish,
  createKitchenOrder,
  deleteChefDish,
  fetchChefKitchenOrders,
  fetchChefKitchenSettings,
  fetchKitchenMenu,
  fetchRecentKitchenOrders,
  respondKitchenOrder,
  sendChefTestBark,
  sendGuestTestBark,
  submitKitchenOrderFeedback,
  toggleChefDishSoldOut,
  updateChefDish,
  updateChefKitchenSettings,
  updateChefOrderStatus,
  uploadImage as apiUploadImage,
  type KitchenDish,
  type KitchenMenuVO,
  type KitchenOrderItem,
  type KitchenOrderVO,
} from '../../api'
import { getUploadedImageUrl } from '../../utils/format'
import { toast } from '../../utils/toast'

const ACCESS_KEY_STORAGE = 'kitchen_access_key'
const GUEST_NAME_STORAGE = 'kitchen_guest_name'
const TARGET_BARK_STORAGE = 'kitchen_target_bark_url'
const MY_BARK_STORAGE = 'kitchen_my_bark_url'

const props = defineProps<{
  isLoggedIn: boolean
  canManage?: boolean
}>()

const emit = defineEmits<{
  openLogin: []
}>()

interface CartItem {
  dishId: number
  name: string
  category: string
  imageUrl?: string | null
  quantity: number
  note: string
}

const loading = ref(true)
const errorMessage = ref<string | null>(null)
const menuData = ref<KitchenMenuVO | null>(null)
const accessKey = ref('')
const keyInput = ref('')

const mainTab = ref<'menu' | 'orders' | 'chef'>('menu')
const chefTab = ref<'orders' | 'dishes' | 'settings'>('orders')
const activeCategory = ref('')

const cart = ref<CartItem[]>([])
const showCartSheet = ref(false)
const showCheckoutSheet = ref(false)
const showWishModal = ref(false)
const submittingOrder = ref(false)
const submittedOrder = ref<KitchenOrderVO | null>(null)

const recentOrders = ref<KitchenOrderVO[]>([])
const loadingOrders = ref(false)

const chefOrders = ref<KitchenOrderVO[]>([])
const loadingChefOrders = ref(false)
const chefDishesLoading = ref(false)
const showDishSheet = ref(false)
const editingDishId = ref<number | null>(null)
const savingDish = ref(false)
const uploadingDishPhoto = ref(false)
const dishPhotoInputRef = ref<HTMLInputElement | null>(null)

const loadingSettings = ref(false)
const savingSettings = ref(false)
const testingBark = ref(false)
const testingPartnerBark = ref(false)

const perOrderReplyMap = reactive<Record<number, string>>({})
const sendingReplyOrderId = ref<number | null>(null)
const expandedRespondOrderId = ref<number | null>(null)
const ordersTabReplyMap = reactive<Record<number, string>>({})
const sendingOrdersTabReplyId = ref<number | null>(null)
const showLocalBarkSheet = ref(false)
const localTargetBarkUrl = ref('')
const localMyBarkUrl = ref('')
const testingLocalPeerBark = ref(false)
const testingLocalSelfBark = ref(false)
const feedbackTargetOrder = ref<KitchenOrderVO | null>(null)
const feedbackForm = reactive({
  rating: 5,
  feedback: '',
})
const submittingFeedback = ref(false)

let ordersPollTimer: ReturnType<typeof setInterval> | null = null

const checkoutForm = reactive({
  guestName: '',
  mealTime: '今晚就吃',
  tasteTags: [] as string[],
  wishDish: '',
  remark: '',
})

const dishForm = reactive({
  name: '',
  category: '拿手硬菜',
  description: '',
  imageUrl: 'emoji:🍽️',
  tags: '',
  spiceLevel: 0,
  prepMinutes: 15,
  isFeatured: 0,
  sortOrder: 100,
})

const settingsForm = reactive({
  shopName: 'Cassian 的私房小馆',
  shopNotice: '',
  isOpen: true,
  barkUrl: '',
  partnerBarkUrl: '',
  accessCode: '',
})

const mealTimeOptions = ['今晚就吃', '现在开做', '明天中午', '明天晚上', '周末安排']
const tastePresetTags = ['不要香菜', '少油少盐', '微辣即可', '重辣过瘾', '多放蒜末', '不要葱姜', '多汤汁下饭']
const chefQuickReplies = ['收到，马上开做！', '正在炒，15分钟开饭', '出锅啦快来洗手吃饭！', '有道菜缺食材，换一个行不？']
const praisePresetTags = ['太好吃啦炫光盘！', '比外卖香一万倍', '大厨手艺又进步了', '汤超好喝超暖胃', '下次还要点这个']
const ratingLabels: Record<number, string> = {
  1: '今天发挥失常，下次加油',
  2: '味道还行，仍有进步空间',
  3: '家常好味道，吃饱了～',
  4: '非常好吃，大厨辛苦了！',
  5: '米其林三星私房大厨！',
}
const emojiQuickPicks = ['🍗', '🥩', '🦐', '🍲', '🍅', '🥬', '🍚', '🍜', '🥟', '🧋', '🍰', '🍽️']
const categoryQuickPicks = ['拿手硬菜', '快手小炒', '汤品主食', '甜品饮品']

const isChefAuthorized = computed(() => Boolean(menuData.value?.isChef))
const totalCartCount = computed(() => cart.value.reduce((sum, i) => sum + i.quantity, 0))
const totalActionBadge = computed(() => totalCartCount.value + (checkoutForm.wishDish.trim() ? 1 : 0))
const pendingChefCount = computed(() => chefOrders.value.filter(o => o.status === 0 || o.status === 1).length)

const groupedDishes = computed(() => {
  const dishes = menuData.value?.dishes ?? []
  const cats = menuData.value?.categories ?? []
  return cats
    .map(cat => ({
      category: cat,
      items: dishes.filter(d => d.category === cat),
    }))
    .filter(g => g.items.length > 0)
})

const categoryCounts = computed(() => {
  const map: Record<string, number> = {}
  for (const item of cart.value) {
    map[item.category] = (map[item.category] || 0) + item.quantity
  }
  return map
})

function isEmojiCover(url?: string | null): boolean {
  return Boolean(url && url.startsWith('emoji:'))
}

function getEmojiFromCover(url?: string | null): string {
  if (!url) return '🍽️'
  if (url.startsWith('emoji:')) return url.slice(6) || '🍽️'
  return '🍽️'
}

function splitTags(tags?: string | null): string[] {
  if (!tags) return []
  return tags.split(/[,，、]/).map(s => s.trim()).filter(Boolean).slice(0, 3)
}

function getCartQty(dishId: number): number {
  return cart.value.find(c => c.dishId === dishId)?.quantity ?? 0
}

function addToCart(dish: KitchenDish) {
  if (dish.isSoldOut === 1) {
    toast('这道菜今天暂时售罄啦', 'info')
    return
  }
  const existing = cart.value.find(c => c.dishId === dish.id)
  if (existing) {
    existing.quantity = Math.min(20, existing.quantity + 1)
  } else {
    cart.value.push({
      dishId: dish.id,
      name: dish.name,
      category: dish.category,
      imageUrl: dish.imageUrl,
      quantity: 1,
      note: '',
    })
  }
}

function decrementFromCart(dishId: number) {
  const idx = cart.value.findIndex(c => c.dishId === dishId)
  if (idx < 0) return
  if (cart.value[idx].quantity <= 1) {
    cart.value.splice(idx, 1)
  } else {
    cart.value[idx].quantity -= 1
  }
}

function clearCart() {
  cart.value = []
  showCartSheet.value = false
}

function pickRandomTable() {
  const dishes = (menuData.value?.dishes ?? []).filter(d => d.isSoldOut !== 1)
  if (!dishes.length) {
    toast('菜单里还没有可点的菜品哦', 'info')
    return
  }
  const mains = dishes.filter(d => d.category === '拿手硬菜' || d.category === '快手小炒')
  const sides = dishes.filter(d => d.category === '汤品主食' || d.category === '甜品饮品')

  const pickOne = (pool: KitchenDish[], excludeIds: Set<number>): KitchenDish | null => {
    const candidates = pool.filter(d => !excludeIds.has(d.id))
    if (!candidates.length) return null
    return candidates[Math.floor(Math.random() * candidates.length)]
  }

  const chosen: KitchenDish[] = []
  const usedIds = new Set<number>()

  const first = pickOne(mains.length ? mains : dishes, usedIds)
  if (first) {
    chosen.push(first)
    usedIds.add(first.id)
  }
  const second = pickOne(mains.length >= 2 ? mains : dishes, usedIds)
  if (second) {
    chosen.push(second)
    usedIds.add(second.id)
  }
  const third = pickOne(sides.length ? sides : dishes, usedIds)
  if (third) {
    chosen.push(third)
    usedIds.add(third.id)
  }

  for (const dish of chosen) {
    addToCart(dish)
  }
  toast(`大厨随机配好了：${chosen.map(d => d.name).join(' + ')}`, 'success')
}

function toggleTasteTag(tag: string) {
  const idx = checkoutForm.tasteTags.indexOf(tag)
  if (idx >= 0) {
    checkoutForm.tasteTags.splice(idx, 1)
  } else {
    checkoutForm.tasteTags.push(tag)
  }
}

function openCheckout() {
  if (!totalCartCount.value && !checkoutForm.wishDish.trim()) {
    toast('先选几道想吃的菜，或者写个许愿菜吧～', 'info')
    return
  }
  showCartSheet.value = false
  showCheckoutSheet.value = true
}

function scrollToCategory(cat: string) {
  activeCategory.value = cat
  const el = document.getElementById(`kitchen-cat-${encodeURIComponent(cat)}`)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

async function loadMenu(silent = false) {
  if (!silent) loading.value = true
  errorMessage.value = null
  try {
    const res = await fetchKitchenMenu(accessKey.value)
    menuData.value = res
    if (res.categories.length && !res.categories.includes(activeCategory.value)) {
      activeCategory.value = res.categories[0]
    }
    if (res.unlocked && mainTab.value === 'orders') {
      void loadRecentOrders()
    }
    if (res.isChef && mainTab.value === 'chef') {
      void loadChefTabData()
    }
  } catch (err: any) {
    errorMessage.value = err?.message || '小馆菜单加载失败'
  } finally {
    loading.value = false
  }
}

async function handleUnlock() {
  const cleaned = keyInput.value.trim()
  if (!cleaned) {
    toast('请输入邀请暗号', 'info')
    return
  }
  accessKey.value = cleaned
  try {
    localStorage.setItem(ACCESS_KEY_STORAGE, cleaned)
  } catch {
    // ignore storage limits
  }
  await loadMenu()
  if (menuData.value && !menuData.value.unlocked) {
    toast('暗号不太对哦，请再核对一下', 'error')
  } else {
    toast('欢迎光临私房小馆！', 'success')
  }
}

async function handleSubmitOrder() {
  if (!totalCartCount.value && !checkoutForm.wishDish.trim()) {
    toast('请至少选择一道菜或填写许愿菜', 'info')
    return
  }
  const guestName = checkoutForm.guestName.trim() || '神秘食客'
  try {
    localStorage.setItem(GUEST_NAME_STORAGE, guestName)
  } catch {
    // ignore
  }

  submittingOrder.value = true
  try {
    const items: KitchenOrderItem[] = cart.value.map(c => ({
      dishId: c.dishId,
      name: c.name,
      quantity: c.quantity,
      note: c.note.trim() || undefined,
    }))
    const order = await createKitchenOrder(
      {
        guestName,
        mealTime: checkoutForm.mealTime,
        tasteTags: [...checkoutForm.tasteTags],
        wishDish: checkoutForm.wishDish.trim() || undefined,
        remark: checkoutForm.remark.trim() || undefined,
        targetBarkUrl: localTargetBarkUrl.value.trim() || undefined,
        guestBarkUrl: localMyBarkUrl.value.trim() || undefined,
        items,
      },
      accessKey.value,
    )
    submittedOrder.value = order
    cart.value = []
    checkoutForm.wishDish = ''
    checkoutForm.remark = ''
    showCheckoutSheet.value = false
    toast('下单成功，已给大厨发送通知！', 'success')
    void loadMenu(true)
    void loadRecentOrders()
  } catch (err: any) {
    toast(err?.message || '下单失败，请稍后重试', 'error')
  } finally {
    submittingOrder.value = false
  }
}

async function loadRecentOrders(silent = false) {
  if (!silent) loadingOrders.value = true
  try {
    recentOrders.value = await fetchRecentKitchenOrders(accessKey.value)
  } catch (err: any) {
    if (!silent) toast(err?.message || '订单加载失败', 'error')
  } finally {
    if (!silent) loadingOrders.value = false
  }
}

function openFeedbackSheet(order: KitchenOrderVO) {
  feedbackTargetOrder.value = order
  feedbackForm.rating = order.guestRating || 5
  feedbackForm.feedback = order.guestFeedback || ''
}

function appendPraiseChip(chip: string) {
  const cur = feedbackForm.feedback.trim()
  if (!cur) {
    feedbackForm.feedback = chip
  } else if (!cur.includes(chip)) {
    feedbackForm.feedback = `${cur}，${chip}`
  }
}

async function handleSubmitFeedback() {
  const order = feedbackTargetOrder.value
  if (!order) return
  submittingFeedback.value = true
  try {
    const updated = await submitKitchenOrderFeedback(
      order.id,
      {
        rating: feedbackForm.rating,
        feedback: feedbackForm.feedback.trim() || '超好吃，炫光盘！',
      },
      accessKey.value,
    )
    recentOrders.value = recentOrders.value.map(o => (o.id === order.id ? updated : o))
    chefOrders.value = chefOrders.value.map(o => (o.id === order.id ? updated : o))
    feedbackTargetOrder.value = null
    toast('夸夸已送到大厨手机上啦 💖', 'success')
  } catch (err: any) {
    toast(err?.message || '评价提交失败', 'error')
  } finally {
    submittingFeedback.value = false
  }
}

async function handleGuestRespondStatus(orderId: number, status: number) {
  const reply = (ordersTabReplyMap[orderId] || '').trim() || undefined
  try {
    const updated = await respondKitchenOrder(orderId, status, reply, accessKey.value)
    recentOrders.value = recentOrders.value.map(o => (o.id === orderId ? updated : o))
    chefOrders.value = chefOrders.value.map(o => (o.id === orderId ? updated : o))
    if (reply) ordersTabReplyMap[orderId] = ''
    if (status === 2 || status === 3) expandedRespondOrderId.value = null
    toast(`已更新为「${updated.statusLabel}」并通知点菜人`, 'success')
  } catch (err: any) {
    toast(err?.message || '操作失败，请稍后重试', 'error')
  }
}

async function handleGuestRespondReplyOnly(orderId: number) {
  const reply = (ordersTabReplyMap[orderId] || '').trim()
  if (!reply) {
    toast('先输入要回话的内容哦', 'info')
    return
  }
  sendingOrdersTabReplyId.value = orderId
  try {
    const updated = await respondKitchenOrder(orderId, null, reply, accessKey.value)
    recentOrders.value = recentOrders.value.map(o => (o.id === orderId ? updated : o))
    chefOrders.value = chefOrders.value.map(o => (o.id === orderId ? updated : o))
    ordersTabReplyMap[orderId] = ''
    toast('回话已推送到对方手机', 'success')
  } catch (err: any) {
    toast(err?.message || '回话发送失败', 'error')
  } finally {
    sendingOrdersTabReplyId.value = null
  }
}

function saveLocalBarkSettings() {
  try {
    localStorage.setItem(TARGET_BARK_STORAGE, localTargetBarkUrl.value.trim())
    localStorage.setItem(MY_BARK_STORAGE, localMyBarkUrl.value.trim())
  } catch {
    // ignore storage errors
  }
  showLocalBarkSheet.value = false
  toast('推送设置已保存', 'success')
}

async function handleTestLocalBark(target: 'peer' | 'self') {
  const url = target === 'peer' ? localTargetBarkUrl.value.trim() : localMyBarkUrl.value.trim()
  if (!url) {
    toast(target === 'peer' ? '请先填对方的 Bark 密钥或链接' : '请先填你自己的 Bark 密钥或链接', 'info')
    return
  }
  if (target === 'peer') testingLocalPeerBark.value = true
  else testingLocalSelfBark.value = true
  try {
    await sendGuestTestBark(url, target, accessKey.value)
    toast(target === 'peer' ? '测试消息已推给对方 iPhone！' : '测试消息已推到你这台 iPhone！', 'success')
  } catch (err: any) {
    toast(err?.message || '测试推送失败，请检查 Bark 密钥', 'error')
  } finally {
    testingLocalPeerBark.value = false
    testingLocalSelfBark.value = false
  }
}

function reorderItems(order: KitchenOrderVO) {
  const dishMap = new Map((menuData.value?.dishes ?? []).map(d => [d.id, d]))
  let added = 0
  for (const item of order.items) {
    const matched = item.dishId ? dishMap.get(item.dishId) : undefined
    if (matched && matched.isSoldOut === 1) continue
    const existing = item.dishId ? cart.value.find(c => c.dishId === item.dishId) : undefined
    if (existing) {
      existing.quantity = Math.min(20, existing.quantity + item.quantity)
      added += item.quantity
    } else if (item.dishId) {
      cart.value.push({
        dishId: item.dishId,
        name: matched?.name || item.name,
        category: matched?.category || '拿手硬菜',
        imageUrl: matched?.imageUrl,
        quantity: item.quantity,
        note: item.note || '',
      })
      added += item.quantity
    }
  }
  if (order.wishDish && !checkoutForm.wishDish) {
    checkoutForm.wishDish = order.wishDish
  }
  if (added > 0 || order.wishDish) {
    mainTab.value = 'menu'
    toast(`已加入 ${added} 份菜品到餐盘`, 'success')
  } else {
    toast('原订单菜品暂不可选', 'info')
  }
}

async function loadChefOrders() {
  loadingChefOrders.value = true
  try {
    chefOrders.value = await fetchChefKitchenOrders()
  } catch (err: any) {
    toast(err?.message || '后厨订单加载失败', 'error')
  } finally {
    loadingChefOrders.value = false
  }
}

async function handleStatusChange(orderId: number, status: number) {
  const reply = (perOrderReplyMap[orderId] || '').trim() || undefined
  try {
    const updated = await updateChefOrderStatus(orderId, status, reply)
    chefOrders.value = chefOrders.value.map(o => (o.id === orderId ? updated : o))
    recentOrders.value = recentOrders.value.map(o => (o.id === orderId ? updated : o))
    if (reply) perOrderReplyMap[orderId] = ''
    toast(`订单已更新为「${updated.statusLabel}」，已通知对方`, 'success')
  } catch (err: any) {
    toast(err?.message || '状态更新失败', 'error')
  }
}

async function handleSendReplyOnly(orderId: number) {
  const reply = (perOrderReplyMap[orderId] || '').trim()
  if (!reply) {
    toast('先输入要回复的一句话哦', 'info')
    return
  }
  sendingReplyOrderId.value = orderId
  try {
    const updated = await updateChefOrderStatus(orderId, null, reply)
    chefOrders.value = chefOrders.value.map(o => (o.id === orderId ? updated : o))
    recentOrders.value = recentOrders.value.map(o => (o.id === orderId ? updated : o))
    perOrderReplyMap[orderId] = ''
    toast('已发送回话并推送到对方 iPhone', 'success')
  } catch (err: any) {
    toast(err?.message || '发送回复失败', 'error')
  } finally {
    sendingReplyOrderId.value = null
  }
}

function openCreateDish() {
  editingDishId.value = null
  dishForm.name = ''
  dishForm.category = activeCategory.value || '拿手硬菜'
  dishForm.description = ''
  dishForm.imageUrl = 'emoji:🍽️'
  dishForm.tags = '招牌'
  dishForm.spiceLevel = 0
  dishForm.prepMinutes = 15
  dishForm.isFeatured = 0
  dishForm.sortOrder = 100
  showDishSheet.value = true
}

function openEditDish(dish: KitchenDish) {
  editingDishId.value = dish.id
  dishForm.name = dish.name
  dishForm.category = dish.category
  dishForm.description = dish.description || ''
  dishForm.imageUrl = dish.imageUrl || 'emoji:🍽️'
  dishForm.tags = dish.tags || ''
  dishForm.spiceLevel = dish.spiceLevel ?? 0
  dishForm.prepMinutes = dish.prepMinutes ?? 15
  dishForm.isFeatured = dish.isFeatured ?? 0
  dishForm.sortOrder = dish.sortOrder ?? 100
  showDishSheet.value = true
}

async function handleDishPhotoChange(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file) return
  if (file.size > 10 * 1024 * 1024) {
    toast('图片大小不能超过 10MB', 'error')
    return
  }
  uploadingDishPhoto.value = true
  try {
    const fd = new FormData()
    fd.append('file', file)
    fd.append('usageType', '3')
    const data = await apiUploadImage(fd)
    const url = data ? getUploadedImageUrl(data) : ''
    if (!url) {
      toast('图片上传失败，请重试', 'error')
      return
    }
    dishForm.imageUrl = url
    toast('菜品照片已上传', 'success')
  } catch {
    toast('图片上传失败，请重试', 'error')
  } finally {
    uploadingDishPhoto.value = false
  }
}

async function handleSaveDish() {
  if (!dishForm.name.trim()) {
    toast('请填写菜品名称', 'info')
    return
  }
  savingDish.value = true
  try {
    const payload = {
      name: dishForm.name.trim(),
      category: dishForm.category.trim() || '拿手硬菜',
      description: dishForm.description.trim(),
      imageUrl: dishForm.imageUrl.trim() || 'emoji:🍽️',
      tags: dishForm.tags.trim(),
      spiceLevel: dishForm.spiceLevel,
      prepMinutes: dishForm.prepMinutes,
      isFeatured: dishForm.isFeatured,
      sortOrder: dishForm.sortOrder,
    }
    if (editingDishId.value) {
      await updateChefDish(editingDishId.value, payload)
      toast('菜品已更新', 'success')
    } else {
      await createChefDish(payload)
      toast('新菜品已上架', 'success')
    }
    showDishSheet.value = false
    await loadMenu(true)
  } catch (err: any) {
    toast(err?.message || '保存菜品失败', 'error')
  } finally {
    savingDish.value = false
  }
}

async function handleToggleSoldOut(dish: KitchenDish) {
  chefDishesLoading.value = true
  try {
    const nextVal = dish.isSoldOut === 1 ? 0 : 1
    await toggleChefDishSoldOut(dish.id, nextVal)
    toast(nextVal === 1 ? `已标记「${dish.name}」售罄` : `「${dish.name}」已恢复供应`, 'info')
    await loadMenu(true)
  } catch (err: any) {
    toast(err?.message || '操作失败', 'error')
  } finally {
    chefDishesLoading.value = false
  }
}

async function handleDeleteDish(dish: KitchenDish) {
  if (!window.confirm(`确定删除菜品「${dish.name}」吗？`)) return
  try {
    await deleteChefDish(dish.id)
    toast('菜品已删除', 'info')
    await loadMenu(true)
  } catch (err: any) {
    toast(err?.message || '删除失败', 'error')
  }
}

async function loadChefSettings() {
  loadingSettings.value = true
  try {
    const s = await fetchChefKitchenSettings()
    settingsForm.shopName = s.shopName
    settingsForm.shopNotice = s.shopNotice
    settingsForm.isOpen = s.isOpen
    settingsForm.barkUrl = s.barkUrl || ''
    settingsForm.partnerBarkUrl = s.partnerBarkUrl || ''
    settingsForm.accessCode = s.accessCode || ''
  } catch (err: any) {
    toast(err?.message || '设置加载失败', 'error')
  } finally {
    loadingSettings.value = false
  }
}

async function handleSaveSettings() {
  savingSettings.value = true
  try {
    const s = await updateChefKitchenSettings({
      shopName: settingsForm.shopName.trim(),
      shopNotice: settingsForm.shopNotice.trim(),
      isOpen: settingsForm.isOpen,
      barkUrl: settingsForm.barkUrl.trim(),
      partnerBarkUrl: settingsForm.partnerBarkUrl.trim(),
      accessCode: settingsForm.accessCode.trim(),
    })
    settingsForm.shopName = s.shopName
    settingsForm.shopNotice = s.shopNotice
    settingsForm.isOpen = s.isOpen
    settingsForm.barkUrl = s.barkUrl
    settingsForm.partnerBarkUrl = s.partnerBarkUrl
    settingsForm.accessCode = s.accessCode
    toast('小馆与双向 Bark 设置已保存', 'success')
    await loadMenu(true)
  } catch (err: any) {
    toast(err?.message || '保存失败', 'error')
  } finally {
    savingSettings.value = false
  }
}

async function handleTestBark(target: 'chef' | 'partner') {
  if (target === 'partner') {
    testingPartnerBark.value = true
  } else {
    testingBark.value = true
  }
  try {
    const url = target === 'partner' ? settingsForm.partnerBarkUrl.trim() : settingsForm.barkUrl.trim()
    await sendChefTestBark(url, target)
    toast(
      target === 'partner'
        ? '已向对象 iPhone 发送测试推送！'
        : '已向大厨 iPhone 发送测试推送！',
      'success',
    )
  } catch (err: any) {
    toast(err?.message || 'Bark 测试推送失败', 'error')
  } finally {
    testingBark.value = false
    testingPartnerBark.value = false
  }
}

async function copyShareLink() {
  if (typeof window === 'undefined') return
  const base = `${window.location.origin}/kitchen`
  const code = settingsForm.accessCode.trim()
  const shareUrl = code ? `${base}?key=${encodeURIComponent(code)}` : base
  try {
    await navigator.clipboard?.writeText(shareUrl)
    toast('已复制专属点菜链接，可直接发给对象或朋友！', 'success')
  } catch {
    toast(shareUrl, 'info')
  }
}

async function loadChefTabData() {
  if (!isChefAuthorized.value) return
  await Promise.all([loadChefOrders(), loadChefSettings()])
}

function switchMainTab(tab: 'menu' | 'orders' | 'chef') {
  mainTab.value = tab
  if (tab === 'orders' && menuData.value?.unlocked) {
    void loadRecentOrders()
  } else if (tab === 'chef' && isChefAuthorized.value) {
    void loadChefTabData()
  }
}

function statusClass(status: number): string {
  switch (status) {
    case 1:
      return 'st-cooking'
    case 2:
      return 'st-done'
    case 3:
      return 'st-cancel'
    default:
      return 'st-pending'
  }
}

function stopOrdersPolling() {
  if (ordersPollTimer !== null) {
    clearInterval(ordersPollTimer)
    ordersPollTimer = null
  }
}

function syncOrdersPolling() {
  stopOrdersPolling()
  if (
    mainTab.value === 'orders'
    && menuData.value?.unlocked
    && (typeof document === 'undefined' || document.visibilityState === 'visible')
  ) {
    ordersPollTimer = setInterval(() => {
      if (mainTab.value === 'orders' && menuData.value?.unlocked) {
        void loadRecentOrders(true)
      }
    }, 15_000)
  }
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible' && mainTab.value === 'orders' && menuData.value?.unlocked) {
    void loadRecentOrders(true)
  }
  syncOrdersPolling()
}

watch(
  () => props.isLoggedIn,
  () => {
    void loadMenu(true)
  },
)

watch([mainTab, () => menuData.value?.unlocked], () => {
  syncOrdersPolling()
})

onMounted(() => {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search)
    const urlKey = params.get('key')
    const urlTab = params.get('tab')
    if (urlKey && urlKey.trim()) {
      accessKey.value = urlKey.trim()
      try {
        localStorage.setItem(ACCESS_KEY_STORAGE, accessKey.value)
      } catch {
        // ignore
      }
      params.delete('key')
      const rest = params.toString()
      window.history.replaceState({}, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`)
    } else {
      try {
        accessKey.value = localStorage.getItem(ACCESS_KEY_STORAGE) || ''
      } catch {
        accessKey.value = ''
      }
    }

    if (urlTab === 'chef') {
      mainTab.value = 'chef'
    } else if (urlTab === 'orders') {
      mainTab.value = 'orders'
    }

    try {
      checkoutForm.guestName = localStorage.getItem(GUEST_NAME_STORAGE) || ''
      localTargetBarkUrl.value = localStorage.getItem(TARGET_BARK_STORAGE) || ''
      localMyBarkUrl.value = localStorage.getItem(MY_BARK_STORAGE) || ''
    } catch {
      checkoutForm.guestName = ''
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }
  void loadMenu()
})

onUnmounted(() => {
  stopOrdersPolling()
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  }
})
</script>

<template>
  <div class="kitchen-stage">
    <div class="kitchen-app">
      <!-- Top Header -->
      <header class="k-header">
        <div class="k-header-top">
          <div class="k-brand">
            <div class="k-logo">
              <UtensilsCrossed :size="18" />
            </div>
            <div class="k-brand-copy">
              <h1>{{ menuData?.shopName || '私房小馆' }}</h1>
              <div class="k-status-row">
                <span class="k-status-pill" :class="{ closed: menuData && !menuData.isOpen }">
                  <i class="k-dot"></i>
                  {{ menuData?.isOpen === false ? '休息中' : '营业中' }}
                </span>
                <span v-if="menuData?.unlocked && menuData?.dishes?.length" class="k-dish-count">
                  {{ menuData.dishes.filter(d => d.isSoldOut !== 1).length }} 道拿手菜可点
                </span>
              </div>
            </div>
          </div>

          <div class="k-header-ops">
            <button
              v-if="menuData?.unlocked"
              type="button"
              class="k-push-pill"
              title="配置本机下单推送密钥"
              @click="showLocalBarkSheet = true"
            >
              <BellRing :size="13" />
              <span>推送</span>
              <i class="k-push-dot" :class="{ ready: Boolean(localTargetBarkUrl.trim()) }"></i>
            </button>

            <button
              type="button"
              class="k-chef-pill"
              :class="{ active: mainTab === 'chef' }"
              @click="switchMainTab(mainTab === 'chef' ? 'menu' : 'chef')"
            >
              <ChefHat :size="14" />
              <span>{{ mainTab === 'chef' ? '回点单' : '后厨' }}</span>
              <em v-if="pendingChefCount > 0 && mainTab !== 'chef'" class="k-badge">{{ pendingChefCount }}</em>
            </button>
          </div>
        </div>

        <p v-if="menuData?.shopNotice && menuData?.unlocked" class="k-notice">
          {{ menuData.shopNotice }}
        </p>

        <nav v-if="menuData?.unlocked && mainTab !== 'chef'" class="k-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="mainTab === 'menu'"
            class="k-tab"
            :class="{ active: mainTab === 'menu' }"
            @click="switchMainTab('menu')"
          >
            今日点菜
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="mainTab === 'orders'"
            class="k-tab"
            :class="{ active: mainTab === 'orders' }"
            @click="switchMainTab('orders')"
          >
            订单动态
          </button>
        </nav>
      </header>

      <!-- Loading -->
      <div v-if="loading && !menuData" class="k-loading">
        <div class="k-skel-card" v-for="n in 4" :key="n"></div>
      </div>

      <!-- Error -->
      <div v-else-if="errorMessage && !menuData" class="k-center-box">
        <p>{{ errorMessage }}</p>
        <button type="button" class="k-primary-btn" @click="loadMenu()">重新加载</button>
      </div>

      <!-- Invite Code Lock Screen -->
      <section v-else-if="menuData && !menuData.unlocked && mainTab !== 'chef'" class="k-lock-card">
        <div class="k-lock-icon">
          <Lock :size="26" />
        </div>
        <h2>私房小馆 · 凭暗号入座</h2>
        <p>这是大厨给对象和朋友准备的私人点菜本，输入邀请暗号就能立刻点菜。</p>
        <form class="k-lock-form" @submit.prevent="handleUnlock">
          <div class="k-key-field">
            <KeyRound :size="16" />
            <input v-model="keyInput" type="text" placeholder="输入邀请暗号" autocomplete="off" />
          </div>
          <button type="submit" class="k-primary-btn">解锁点菜</button>
        </form>
        <button type="button" class="k-link-btn" @click="emit('openLogin')">我是大厨本人，直接登录</button>
      </section>

      <!-- Tab 1: 点菜 -->
      <main v-else-if="mainTab === 'menu' && menuData" class="k-menu-view">
        <!-- Fun Shortcuts -->
        <div class="k-quick-strip">
          <button type="button" class="k-fun-chip is-dice" @click="pickRandomTable">
            <Dices :size="15" />
            <span>随便吃点 · 帮我配一桌</span>
          </button>
          <button type="button" class="k-fun-chip is-wish" @click="showWishModal = true">
            <Sparkles :size="15" />
            <span>菜单外许愿</span>
          </button>
        </div>

        <div class="k-split-board">
          <!-- Left Category Rail -->
          <aside class="k-cat-rail" aria-label="菜品分类">
            <button
              v-for="cat in menuData.categories"
              :key="cat"
              type="button"
              class="k-cat-btn"
              :class="{ active: activeCategory === cat }"
              @click="scrollToCategory(cat)"
            >
              <span>{{ cat }}</span>
              <em v-if="categoryCounts[cat]" class="k-cat-count">{{ categoryCounts[cat] }}</em>
            </button>
          </aside>

          <!-- Right Dish Feed -->
          <section class="k-dish-feed">
            <div v-if="!groupedDishes.length" class="k-empty-feed">
              菜单空空如也，点右上角「后厨」上架第一道菜吧～
            </div>

            <div
              v-for="group in groupedDishes"
              :key="group.category"
              :id="`kitchen-cat-${encodeURIComponent(group.category)}`"
              class="k-cat-group"
            >
              <h2 class="k-cat-title">{{ group.category }}</h2>

              <article
                v-for="dish in group.items"
                :key="dish.id"
                class="k-dish-card"
                :class="{ 'is-sold-out': dish.isSoldOut === 1 }"
              >
                <div class="k-dish-thumb">
                  <span v-if="isEmojiCover(dish.imageUrl)" class="k-dish-emoji">{{ getEmojiFromCover(dish.imageUrl) }}</span>
                  <img v-else-if="dish.imageUrl" :src="dish.imageUrl" :alt="dish.name" loading="lazy" />
                  <span v-else class="k-dish-emoji">🍽️</span>
                  <span v-if="dish.isFeatured === 1" class="k-feat-badge">招牌</span>
                  <span v-if="dish.isSoldOut === 1" class="k-sold-overlay">今日售罄</span>
                </div>

                <div class="k-dish-body">
                  <div class="k-dish-head">
                    <h3>{{ dish.name }}</h3>
                  </div>
                  <p v-if="dish.description" class="k-dish-desc">{{ dish.description }}</p>

                  <div class="k-dish-tags">
                    <span v-if="dish.spiceLevel > 0" class="k-spice-tag">
                      <Flame :size="10" />
                      {{ '辣'.repeat(dish.spiceLevel) }}
                    </span>
                    <span v-for="t in splitTags(dish.tags)" :key="t" class="k-tag">{{ t }}</span>
                  </div>

                  <div class="k-dish-foot">
                    <span class="k-meta">
                      <Clock :size="11" /> {{ dish.prepMinutes || 15 }}m · 点过 {{ dish.orderCount || 0 }} 次
                    </span>

                    <div class="k-stepper">
                      <button
                        v-if="getCartQty(dish.id) > 0"
                        type="button"
                        class="k-step-btn minus"
                        aria-label="减少"
                        @click="decrementFromCart(dish.id)"
                      >
                        <Minus :size="13" />
                      </button>
                      <span v-if="getCartQty(dish.id) > 0" class="k-step-qty">{{ getCartQty(dish.id) }}</span>
                      <button
                        type="button"
                        class="k-step-btn plus"
                        :disabled="dish.isSoldOut === 1"
                        aria-label="加入餐盘"
                        @click="addToCart(dish)"
                      >
                        <Plus :size="14" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </section>
        </div>

        <!-- Floating Bottom Cart Bar -->
        <div class="k-cart-bar-wrap">
          <div class="k-cart-bar" :class="{ empty: totalActionBadge === 0 }">
            <button type="button" class="k-cart-info" @click="totalCartCount > 0 ? (showCartSheet = true) : (showWishModal = true)">
              <span class="k-bag-icon">
                <ShoppingBag :size="18" />
                <em v-if="totalActionBadge > 0" class="k-bag-badge">{{ totalActionBadge }}</em>
              </span>
              <span class="k-cart-summary">
                <template v-if="totalActionBadge > 0">
                  <strong>已选 {{ totalCartCount }} 份菜</strong>
                  <small v-if="checkoutForm.wishDish.trim()">含许愿菜：{{ checkoutForm.wishDish.trim() }}</small>
                  <small v-else>点击查看明细 / 备注口味</small>
                </template>
                <template v-else>
                  <strong>还没选菜呢</strong>
                  <small>挑几道喜欢的，或点「帮我配一桌」</small>
                </template>
              </span>
            </button>
            <button
              type="button"
              class="k-checkout-cta"
              :disabled="totalActionBadge === 0 || !menuData.isOpen"
              @click="openCheckout"
            >
              {{ !menuData.isOpen ? '休息中' : '去下单' }}
            </button>
          </div>
        </div>
      </main>

      <!-- Tab 2: 订单动态 -->
      <main v-else-if="mainTab === 'orders' && menuData?.unlocked" class="k-orders-view">
        <div class="k-section-bar">
          <div>
            <h2>最近点菜记录</h2>
            <span class="k-auto-sync-hint">每 15 秒自动同步做菜状态</span>
          </div>
          <button type="button" class="k-ghost-pill" :disabled="loadingOrders" @click="loadRecentOrders(false)">
            <RefreshCw :size="13" :class="{ spin: loadingOrders }" />
            刷新状态
          </button>
        </div>

        <div v-if="!recentOrders.length && !loadingOrders" class="k-center-box">
          <p>还没有人下单，去点第一顿好吃的吧～</p>
          <button type="button" class="k-primary-btn" @click="switchMainTab('menu')">去点菜</button>
        </div>

        <div v-else class="k-order-list">
          <article v-for="order in recentOrders" :key="order.id" class="k-order-card">
            <div class="k-order-top">
              <div>
                <strong>{{ order.guestName }}</strong>
                <span class="k-order-time">{{ order.mealTime }} · {{ order.createTime }}</span>
              </div>
              <span class="k-order-status" :class="statusClass(order.status)">{{ order.statusLabel }}</span>
            </div>

            <ul class="k-order-items">
              <li v-for="(item, idx) in order.items" :key="idx">
                <span>{{ item.name }}<em v-if="item.note">（{{ item.note }}）</em></span>
                <b>×{{ item.quantity }}</b>
              </li>
              <li v-if="order.wishDish" class="k-wish-line">
                <span>✨ 许愿菜：{{ order.wishDish }}</span>
              </li>
            </ul>

            <div v-if="order.tasteTags?.length" class="k-order-tags">
              <span v-for="t in order.tasteTags" :key="t">{{ t }}</span>
            </div>

            <p v-if="order.remark" class="k-order-remark">💬 留言：{{ order.remark }}</p>

            <div v-if="order.chefReply" class="k-chef-reply-bubble">
              <strong>👨‍🍳 大厨回话：</strong>
              <span>{{ order.chefReply }}</span>
            </div>

            <div v-if="order.guestRating" class="k-feedback-bubble">
              <div class="k-fb-stars">
                <Star v-for="s in order.guestRating" :key="s" :size="12" class="k-star-filled" />
                <span>我的评价</span>
              </div>
              <p v-if="order.guestFeedback">{{ order.guestFeedback }}</p>
            </div>

            <div class="k-order-foot">
              <span class="k-order-no">#{{ order.orderNo }}</span>
              <div class="k-order-foot-ops">
                <button
                  v-if="order.status === 0 || order.status === 1"
                  type="button"
                  class="k-respond-toggle-btn"
                  @click="expandedRespondOrderId = expandedRespondOrderId === order.id ? null : order.id"
                >
                  <ChefHat :size="12" />
                  <span>{{ expandedRespondOrderId === order.id ? '收起' : '我来做菜 / 回话' }}</span>
                </button>
                <button
                  v-if="order.status === 2 && !order.guestRating"
                  type="button"
                  class="k-praise-btn"
                  @click="openFeedbackSheet(order)"
                >
                  <Heart :size="12" />
                  <span>炫完了 · 夸夸大厨</span>
                </button>
                <button type="button" class="k-reorder-btn" @click="reorderItems(order)">再来一份</button>
              </div>
            </div>

            <div
              v-if="expandedRespondOrderId === order.id && (order.status === 0 || order.status === 1)"
              class="k-orders-respond-panel"
            >
              <div class="k-quick-reply-row">
                <button
                  v-for="qr in chefQuickReplies"
                  :key="qr"
                  type="button"
                  class="k-quick-reply-chip"
                  @click="ordersTabReplyMap[order.id] = qr"
                >
                  {{ qr }}
                </button>
              </div>
              <div class="k-reply-input-row">
                <input
                  v-model="ordersTabReplyMap[order.id]"
                  type="text"
                  placeholder="回对方一句话（接单或出锅时一起发）"
                />
                <button
                  type="button"
                  class="k-send-reply-btn"
                  :disabled="sendingOrdersTabReplyId === order.id"
                  @click="handleGuestRespondReplyOnly(order.id)"
                >
                  <MessageSquare :size="13" />
                  <span>回话</span>
                </button>
              </div>
              <div class="k-chef-actions">
                <button
                  v-if="order.status === 0"
                  type="button"
                  class="k-act-btn primary"
                  @click="handleGuestRespondStatus(order.id, 1)"
                >
                  接单备菜
                </button>
                <button
                  type="button"
                  class="k-act-btn success"
                  @click="handleGuestRespondStatus(order.id, 2)"
                >
                  已出锅上菜
                </button>
                <button
                  type="button"
                  class="k-act-btn muted"
                  @click="handleGuestRespondStatus(order.id, 3)"
                >
                  取消订单
                </button>
              </div>
            </div>
          </article>
        </div>
      </main>

      <!-- Tab 3: 后厨管理 (仅登录大厨可见) -->
      <main v-else-if="mainTab === 'chef'" class="k-chef-view">
        <div v-if="!isChefAuthorized" class="k-lock-card">
          <div class="k-lock-icon">
            <ChefHat :size="26" />
          </div>
          <h2>大厨工作台</h2>
          <p>请使用管理员账号登录后接单、管理菜谱和配置 iPhone Bark 推送通知。</p>
          <button type="button" class="k-primary-btn" @click="emit('openLogin')">登录大厨账号</button>
        </div>

        <template v-else>
          <div class="k-chef-tabs">
            <button type="button" :class="{ active: chefTab === 'orders' }" @click="chefTab = 'orders'; loadChefOrders()">
              接单台 ({{ pendingChefCount }})
            </button>
            <button type="button" :class="{ active: chefTab === 'dishes' }" @click="chefTab = 'dishes'">
              菜谱管理 ({{ menuData?.dishes?.length || 0 }})
            </button>
            <button type="button" :class="{ active: chefTab === 'settings' }" @click="chefTab = 'settings'; loadChefSettings()">
              小馆与 Bark
            </button>
          </div>

          <!-- Chef Orders -->
          <section v-if="chefTab === 'orders'" class="k-chef-section">
            <div class="k-section-bar">
              <h2>全部订单</h2>
              <button type="button" class="k-ghost-pill" :disabled="loadingChefOrders" @click="loadChefOrders">
                <RefreshCw :size="13" :class="{ spin: loadingChefOrders }" />
                刷新
              </button>
            </div>

            <div v-if="!chefOrders.length" class="k-center-box">
              <p>暂时还没有订单记录。</p>
            </div>

            <div v-else class="k-order-list">
              <article v-for="order in chefOrders" :key="order.id" class="k-order-card">
                <div class="k-order-top">
                  <div>
                    <strong>{{ order.guestName }}</strong>
                    <span class="k-order-time">{{ order.mealTime }} · {{ order.createTime }}</span>
                  </div>
                  <div class="k-order-badges">
                    <span v-if="order.barkNotified === 1" class="k-bark-ok" title="已发 Bark 推送">
                      <BellRing :size="11" /> 已推送
                    </span>
                    <span class="k-order-status" :class="statusClass(order.status)">{{ order.statusLabel }}</span>
                  </div>
                </div>

                <ul class="k-order-items">
                  <li v-for="(item, idx) in order.items" :key="idx">
                    <span>{{ item.name }}<em v-if="item.note">（{{ item.note }}）</em></span>
                    <b>×{{ item.quantity }}</b>
                  </li>
                  <li v-if="order.wishDish" class="k-wish-line">
                    <span>✨ 许愿菜：{{ order.wishDish }}</span>
                  </li>
                </ul>

                <div v-if="order.tasteTags?.length" class="k-order-tags">
                  <span v-for="t in order.tasteTags" :key="t">{{ t }}</span>
                </div>
                <p v-if="order.remark" class="k-order-remark">💬 留言：{{ order.remark }}</p>

                <div v-if="order.chefReply" class="k-chef-reply-bubble">
                  <strong>👨‍🍳 已回话：</strong>
                  <span>{{ order.chefReply }}</span>
                </div>

                <div v-if="order.guestRating" class="k-feedback-bubble">
                  <div class="k-fb-stars">
                    <Star v-for="s in order.guestRating" :key="s" :size="12" class="k-star-filled" />
                    <span>食客夸夸</span>
                  </div>
                  <p v-if="order.guestFeedback">{{ order.guestFeedback }}</p>
                </div>

                <div v-if="order.status === 0 || order.status === 1" class="k-chef-reply-box">
                  <div class="k-quick-reply-row">
                    <button
                      v-for="qr in chefQuickReplies"
                      :key="qr"
                      type="button"
                      class="k-quick-reply-chip"
                      @click="perOrderReplyMap[order.id] = qr"
                    >
                      {{ qr }}
                    </button>
                  </div>
                  <div class="k-reply-input-row">
                    <input
                      v-model="perOrderReplyMap[order.id]"
                      type="text"
                      placeholder="捎句话给对方（接单或出锅时一并推送）"
                    />
                    <button
                      type="button"
                      class="k-send-reply-btn"
                      :disabled="sendingReplyOrderId === order.id"
                      title="仅发送回话并推送给对方"
                      @click="handleSendReplyOnly(order.id)"
                    >
                      <MessageSquare :size="13" />
                      <span>回话</span>
                    </button>
                  </div>
                </div>

                <div class="k-chef-actions">
                  <button
                    v-if="order.status === 0"
                    type="button"
                    class="k-act-btn primary"
                    @click="handleStatusChange(order.id, 1)"
                  >
                    接单备菜
                  </button>
                  <button
                    v-if="order.status === 0 || order.status === 1"
                    type="button"
                    class="k-act-btn success"
                    @click="handleStatusChange(order.id, 2)"
                  >
                    已出锅上菜
                  </button>
                  <button
                    v-if="order.status === 0 || order.status === 1"
                    type="button"
                    class="k-act-btn muted"
                    @click="handleStatusChange(order.id, 3)"
                  >
                    取消订单
                  </button>
                </div>
              </article>
            </div>
          </section>

          <!-- Chef Dishes -->
          <section v-else-if="chefTab === 'dishes'" class="k-chef-section">
            <div class="k-section-bar">
              <h2>菜谱管理</h2>
              <button type="button" class="k-primary-btn small" @click="openCreateDish">
                <Plus :size="14" /> 新增菜品
              </button>
            </div>

            <div class="k-chef-dish-list">
              <div v-for="dish in menuData?.dishes || []" :key="dish.id" class="k-chef-dish-row">
                <div class="k-chef-dish-cover">
                  <span v-if="isEmojiCover(dish.imageUrl)">{{ getEmojiFromCover(dish.imageUrl) }}</span>
                  <img v-else-if="dish.imageUrl" :src="dish.imageUrl" :alt="dish.name" />
                  <span v-else>🍽️</span>
                </div>
                <div class="k-chef-dish-info">
                  <div class="k-cd-title">
                    <strong>{{ dish.name }}</strong>
                    <span class="k-cd-cat">{{ dish.category }}</span>
                    <span v-if="dish.isSoldOut === 1" class="k-cd-sold">售罄</span>
                  </div>
                  <small>{{ dish.description || '暂无描述' }}</small>
                </div>
                <div class="k-chef-dish-ops">
                  <button type="button" class="k-mini-op" :disabled="chefDishesLoading" @click="handleToggleSoldOut(dish)">
                    {{ dish.isSoldOut === 1 ? '上架' : '售罄' }}
                  </button>
                  <button type="button" class="k-mini-icon" title="编辑" @click="openEditDish(dish)">
                    <Pencil :size="13" />
                  </button>
                  <button type="button" class="k-mini-icon danger" title="删除" @click="handleDeleteDish(dish)">
                    <Trash2 :size="13" />
                  </button>
                </div>
              </div>
            </div>
          </section>

          <!-- Chef Settings & Bark -->
          <section v-else class="k-chef-section">
            <div class="k-settings-card">
              <div class="k-section-bar">
                <h2>iPhone Bark 推送 &amp; 小馆设置</h2>
                <button type="button" class="k-ghost-pill" @click="copyShareLink">
                  <Copy :size="13" /> 复制专属点菜链接
                </button>
              </div>

              <div v-if="loadingSettings" class="k-loading-inline">正在读取设置...</div>

              <form v-else class="k-form-stack" @submit.prevent="handleSaveSettings">
                <label class="k-field">
                  <span>小馆名称</span>
                  <input v-model="settingsForm.shopName" type="text" placeholder="Cassian 的私房小馆" />
                </label>

                <label class="k-field">
                  <span>营业公告</span>
                  <textarea v-model="settingsForm.shopNotice" rows="2" placeholder="今日想吃什么随便点～"></textarea>
                </label>

                <label class="k-switch-row">
                  <span>当前营业状态</span>
                  <button
                    type="button"
                    class="k-toggle-pill"
                    :class="{ on: settingsForm.isOpen }"
                    @click="settingsForm.isOpen = !settingsForm.isOpen"
                  >
                    {{ settingsForm.isOpen ? '营业中（可下单）' : '休息中（暂停下单）' }}
                  </button>
                </label>

                <label class="k-field">
                  <span>邀请暗号（留空则无需暗号直接进入）</span>
                  <input v-model="settingsForm.accessCode" type="text" placeholder="例如：520 或 love（防路人误点）" />
                </label>

                <div class="k-bark-box">
                  <label class="k-field">
                    <span>👨‍🍳 大厨 iPhone Bark 地址（收点菜 &amp; 夸夸通知）</span>
                    <input
                      v-model="settingsForm.barkUrl"
                      type="text"
                      placeholder="https://api.day.app/你的Key（或直接填Key）"
                    />
                  </label>
                  <div class="k-bark-actions">
                    <button type="button" class="k-ghost-pill" :disabled="testingBark" @click="handleTestBark('chef')">
                      <BellRing :size="13" />
                      {{ testingBark ? '发送中...' : '测试大厨推送' }}
                    </button>
                  </div>
                </div>

                <div class="k-bark-box is-partner">
                  <label class="k-field">
                    <span>💛 对象 iPhone Bark 地址（收接单 / 回话 / 出锅通知）</span>
                    <input
                      v-model="settingsForm.partnerBarkUrl"
                      type="text"
                      placeholder="https://api.day.app/对象的BarkKey"
                    />
                  </label>
                  <p class="k-bark-tip">
                    两个手机各自安装免费的 <b>Bark</b> App，直接粘贴首页 URL（就算误粘了带 <code>/title/body?...</code> 的示例链接也会自动清洗）。
                  </p>
                  <div class="k-bark-actions">
                    <button
                      type="button"
                      class="k-ghost-pill"
                      :disabled="testingPartnerBark"
                      @click="handleTestBark('partner')"
                    >
                      <BellRing :size="13" />
                      {{ testingPartnerBark ? '发送中...' : '测试对象推送' }}
                    </button>
                  </div>
                </div>

                <button type="submit" class="k-primary-btn" :disabled="savingSettings">
                  {{ savingSettings ? '保存中...' : '保存全部设置' }}
                </button>
              </form>
            </div>
          </section>
        </template>
      </main>
    </div>

    <!-- Sheet 1: Cart Detail -->
    <div v-if="showCartSheet" class="k-modal-backdrop" @click.self="showCartSheet = false">
      <div class="k-sheet">
        <div class="k-sheet-head">
          <h3>已选菜品 ({{ totalCartCount }})</h3>
          <div class="k-sheet-head-ops">
            <button type="button" class="k-clear-btn" @click="clearCart">清空</button>
            <button type="button" class="k-close-btn" @click="showCartSheet = false"><X :size="17" /></button>
          </div>
        </div>
        <div class="k-sheet-body">
          <div v-for="item in cart" :key="item.dishId" class="k-cart-item">
            <div class="k-ci-top">
              <strong>{{ item.name }}</strong>
              <div class="k-stepper">
                <button type="button" class="k-step-btn minus" @click="decrementFromCart(item.dishId)"><Minus :size="13" /></button>
                <span class="k-step-qty">{{ item.quantity }}</span>
                <button type="button" class="k-step-btn plus" @click="item.quantity = Math.min(20, item.quantity + 1)"><Plus :size="14" /></button>
              </div>
            </div>
            <input v-model="item.note" type="text" class="k-ci-note" placeholder="单道菜备注（如：少放糖 / 炖烂一点）" />
          </div>
        </div>
        <div class="k-sheet-foot">
          <button type="button" class="k-primary-btn full" @click="openCheckout">填口味并下单</button>
        </div>
      </div>
    </div>

    <!-- Sheet 2: Wish Dish Modal -->
    <div v-if="showWishModal" class="k-modal-backdrop" @click.self="showWishModal = false">
      <div class="k-sheet">
        <div class="k-sheet-head">
          <h3>✨ 菜单外许愿菜品</h3>
          <button type="button" class="k-close-btn" @click="showWishModal = false"><X :size="17" /></button>
        </div>
        <div class="k-sheet-body">
          <p class="k-sheet-sub">想吃什么菜单里暂时没有的菜？直接写在这里，大厨收到推送后尽量安排！</p>
          <input
            v-model="checkoutForm.wishDish"
            type="text"
            class="k-wish-input"
            placeholder="例如：想喝一碗热乎的酸辣粉 / 芝士焗红薯"
            autofocus
          />
        </div>
        <div class="k-sheet-foot">
          <button type="button" class="k-primary-btn full" @click="showWishModal = false; openCheckout()">
            加入并去下单
          </button>
        </div>
      </div>
    </div>

    <!-- Sheet 3: Checkout Details -->
    <div v-if="showCheckoutSheet" class="k-modal-backdrop" @click.self="showCheckoutSheet = false">
      <form class="k-sheet" @submit.prevent="handleSubmitOrder">
        <div class="k-sheet-head">
          <h3>确认点菜单</h3>
          <button type="button" class="k-close-btn" @click="showCheckoutSheet = false"><X :size="17" /></button>
        </div>
        <div class="k-sheet-body k-checkout-body">
          <button
            type="button"
            class="k-checkout-bark-banner"
            :class="{ configured: Boolean(localTargetBarkUrl.trim()) }"
            @click="showLocalBarkSheet = true"
          >
            <BellRing :size="14" />
            <span v-if="localTargetBarkUrl.trim()">
              已配置推送目标（点击修改）
            </span>
            <span v-else>
              未配置本机推送密钥，将使用默认通知（<b>点击配置</b>）
            </span>
          </button>

          <label class="k-field">
            <span>怎么称呼你（下次会自动记住）</span>
            <input v-model="checkoutForm.guestName" type="text" placeholder="例如：宝宝 / 小林" />
          </label>

          <div class="k-field">
            <span>想什么时候吃</span>
            <div class="k-chip-group">
              <button
                v-for="mt in mealTimeOptions"
                :key="mt"
                type="button"
                class="k-chip"
                :class="{ active: checkoutForm.mealTime === mt }"
                @click="checkoutForm.mealTime = mt"
              >
                {{ mt }}
              </button>
            </div>
          </div>

          <div class="k-field">
            <span>口味 &amp; 忌口偏好（可多选）</span>
            <div class="k-chip-group">
              <button
                v-for="tag in tastePresetTags"
                :key="tag"
                type="button"
                class="k-chip"
                :class="{ active: checkoutForm.tasteTags.includes(tag) }"
                @click="toggleTasteTag(tag)"
              >
                <Check v-if="checkoutForm.tasteTags.includes(tag)" :size="11" />
                {{ tag }}
              </button>
            </div>
          </div>

          <label class="k-field">
            <span>顺便许愿一道菜单外菜品（可选）</span>
            <input v-model="checkoutForm.wishDish" type="text" placeholder="没有可留空" />
          </label>

          <label class="k-field">
            <span>给大厨的一句话（可选）</span>
            <textarea v-model="checkoutForm.remark" rows="2" placeholder="比如：少放辣椒、帮我留一杯冰美式～"></textarea>
          </label>
        </div>
        <div class="k-sheet-foot">
          <button type="submit" class="k-primary-btn full" :disabled="submittingOrder">
            {{ submittingOrder ? '正在通知大厨...' : `确认下单（共 ${totalActionBadge} 项）` }}
          </button>
        </div>
      </form>
    </div>

    <!-- Modal 4: Order Confirmed -->
    <div v-if="submittedOrder" class="k-modal-backdrop" @click.self="submittedOrder = null">
      <div class="k-receipt-modal">
        <div class="k-receipt-icon">
          <CheckCircle2 :size="34" />
        </div>
        <h3>点菜成功！大厨已收到</h3>
        <p class="k-receipt-no">订单号 #{{ submittedOrder.orderNo }} · {{ submittedOrder.mealTime }}</p>
        <div class="k-receipt-items">
          <div v-for="(item, idx) in submittedOrder.items" :key="idx">
            <span>{{ item.name }}</span>
            <b>×{{ item.quantity }}</b>
          </div>
          <div v-if="submittedOrder.wishDish" class="wish">
            <span>✨ 许愿菜：{{ submittedOrder.wishDish }}</span>
          </div>
        </div>
        <p class="k-receipt-tip">
          {{ localTargetBarkUrl.trim() ? '已推送至你设置的那台 iPhone，等待对方接单开炒～' : '通知已发送给大厨，可在「订单动态」随时查看做菜进度。' }}
        </p>
        <button
          type="button"
          class="k-primary-btn full"
          @click="submittedOrder = null; switchMainTab('orders')"
        >
          查看订单进度
        </button>
      </div>
    </div>

    <!-- Sheet 5: Chef Add/Edit Dish -->
    <div v-if="showDishSheet" class="k-modal-backdrop" @click.self="showDishSheet = false">
      <form class="k-sheet" @submit.prevent="handleSaveDish">
        <div class="k-sheet-head">
          <h3>{{ editingDishId ? '编辑菜品' : '新增菜品' }}</h3>
          <button type="button" class="k-close-btn" @click="showDishSheet = false"><X :size="17" /></button>
        </div>
        <div class="k-sheet-body k-checkout-body">
          <button
            type="button"
            class="k-checkout-bark-banner"
            :class="{ configured: Boolean(localTargetBarkUrl.trim()) }"
            @click="showLocalBarkSheet = true"
          >
            <BellRing :size="14" />
            <span v-if="localTargetBarkUrl.trim()">
              已配置推送目标（点击修改）
            </span>
            <span v-else>
              未配置本机推送密钥，将使用默认通知（<b>点击配置</b>）
            </span>
          </button>

          <label class="k-field">
            <span>菜品名称 *</span>
            <input v-model="dishForm.name" type="text" placeholder="例如：秘制可乐鸡翅" required />
          </label>

          <div class="k-field">
            <span>分类</span>
            <div class="k-chip-group">
              <button
                v-for="cat in categoryQuickPicks"
                :key="cat"
                type="button"
                class="k-chip"
                :class="{ active: dishForm.category === cat }"
                @click="dishForm.category = cat"
              >
                {{ cat }}
              </button>
            </div>
            <input v-model="dishForm.category" type="text" placeholder="或手动输入分类" />
          </div>

          <label class="k-field">
            <span>菜品描述</span>
            <textarea v-model="dishForm.description" rows="2" placeholder="简单介绍一下做法或口感"></textarea>
          </label>

          <div class="k-field">
            <span>菜品封面（可上传实拍图，或点选 Emoji）</span>
            <div class="k-photo-row">
              <input
                ref="dishPhotoInputRef"
                type="file"
                accept="image/*"
                style="display: none"
                @change="handleDishPhotoChange"
              />
              <button type="button" class="k-ghost-pill" :disabled="uploadingDishPhoto" @click="dishPhotoInputRef?.click()">
                <ImagePlus :size="14" />
                {{ uploadingDishPhoto ? '上传中...' : '上传实拍照片' }}
              </button>
              <span v-if="!isEmojiCover(dishForm.imageUrl)" class="k-photo-preview">已使用图片封面</span>
            </div>
            <div class="k-emoji-picks">
              <button
                v-for="em in emojiQuickPicks"
                :key="em"
                type="button"
                class="k-em-btn"
                :class="{ active: dishForm.imageUrl === `emoji:${em}` }"
                @click="dishForm.imageUrl = `emoji:${em}`"
              >
                {{ em }}
              </button>
            </div>
          </div>

          <div class="k-two-col">
            <label class="k-field">
              <span>辣度 (0-3)</span>
              <select v-model.number="dishForm.spiceLevel">
                <option :value="0">不辣</option>
                <option :value="1">微辣</option>
                <option :value="2">中辣</option>
                <option :value="3">特辣</option>
              </select>
            </label>
            <label class="k-field">
              <span>预计耗时 (分钟)</span>
              <input v-model.number="dishForm.prepMinutes" type="number" min="1" max="240" />
            </label>
          </div>

          <label class="k-field">
            <span>标签（逗号分隔）</span>
            <input v-model="dishForm.tags" type="text" placeholder="招牌,下饭" />
          </label>

          <label class="k-switch-row">
            <span>设为招牌推荐</span>
            <button
              type="button"
              class="k-toggle-pill"
              :class="{ on: dishForm.isFeatured === 1 }"
              @click="dishForm.isFeatured = dishForm.isFeatured === 1 ? 0 : 1"
            >
              {{ dishForm.isFeatured === 1 ? '已设为招牌' : '普通菜品' }}
            </button>
          </label>
        </div>
        <div class="k-sheet-foot">
          <button type="submit" class="k-primary-btn full" :disabled="savingDish">
            {{ savingDish ? '保存中...' : '保存菜品' }}
          </button>
        </div>
      </form>
    </div>

    <!-- Sheet 6: Guest Feedback & Praise -->
    <div v-if="feedbackTargetOrder" class="k-modal-backdrop" @click.self="feedbackTargetOrder = null">
      <form class="k-sheet" @submit.prevent="handleSubmitFeedback">
        <div class="k-sheet-head">
          <h3>💖 夸夸大厨的手艺</h3>
          <button type="button" class="k-close-btn" @click="feedbackTargetOrder = null"><X :size="17" /></button>
        </div>
        <div class="k-sheet-body k-checkout-body">
          <div class="k-star-picker">
            <div class="k-star-row">
              <button
                v-for="s in 5"
                :key="s"
                type="button"
                class="k-star-btn"
                :class="{ active: feedbackForm.rating >= s }"
                :aria-label="`${s}星`"
                @click="feedbackForm.rating = s"
              >
                <Star :size="26" />
              </button>
            </div>
            <span class="k-star-caption">{{ ratingLabels[feedbackForm.rating] }}</span>
          </div>

          <div class="k-field">
            <span>一键彩虹屁（点击追加）</span>
            <div class="k-chip-group">
              <button
                v-for="p in praisePresetTags"
                :key="p"
                type="button"
                class="k-chip"
                :class="{ active: feedbackForm.feedback.includes(p) }"
                @click="appendPraiseChip(p)"
              >
                {{ p }}
              </button>
            </div>
          </div>

          <label class="k-field">
            <span>想对大厨说的话</span>
            <textarea
              v-model="feedbackForm.feedback"
              rows="2"
              placeholder="比如：可乐鸡翅香迷糊了，下次还要吃！"
            ></textarea>
          </label>
        </div>
        <div class="k-sheet-foot">
          <button type="submit" class="k-primary-btn full" :disabled="submittingFeedback">
            <Send :size="15" />
            <span>{{ submittingFeedback ? '发送中...' : '发送夸夸 · 通知大厨' }}</span>
          </button>
        </div>
      </form>
    </div>
    <!-- Sheet 7: Per-Device Local Bark Settings -->
    <div v-if="showLocalBarkSheet" class="k-modal-backdrop" @click.self="showLocalBarkSheet = false">
      <form class="k-sheet" @submit.prevent="saveLocalBarkSettings">
        <div class="k-sheet-head">
          <h3>推送设置</h3>
          <button type="button" class="k-close-btn" @click="showLocalBarkSheet = false"><X :size="17" /></button>
        </div>
        <div class="k-sheet-body k-checkout-body">
          <div class="k-bark-box">
            <label class="k-field">
              <span>接收方 Bark 密钥（下单与评价通知）</span>
              <input
                v-model="localTargetBarkUrl"
                type="text"
                placeholder="输入 Bark 密钥或 https://api.day.app/..."
              />
            </label>
            <div class="k-bark-actions">
              <button
                type="button"
                class="k-ghost-pill"
                :disabled="testingLocalPeerBark"
                @click="handleTestLocalBark('peer')"
              >
                <BellRing :size="13" />
                {{ testingLocalPeerBark ? '发送中...' : '发送测试' }}
              </button>
            </div>
          </div>

          <div class="k-bark-box is-partner">
            <label class="k-field">
              <span>本机 Bark 密钥（选填，接收接单与出锅通知）</span>
              <input
                v-model="localMyBarkUrl"
                type="text"
                placeholder="输入本机 Bark 密钥或地址"
              />
            </label>
            <div class="k-bark-actions">
              <button
                type="button"
                class="k-ghost-pill"
                :disabled="testingLocalSelfBark"
                @click="handleTestLocalBark('self')"
              >
                <BellRing :size="13" />
                {{ testingLocalSelfBark ? '发送中...' : '发送测试' }}
              </button>
            </div>
          </div>
        </div>
        <div class="k-sheet-foot">
          <button type="submit" class="k-primary-btn full">保存设置</button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.kitchen-stage {
  min-height: 100dvh;
  background: #efeae1;
  display: flex;
  justify-content: center;
  color: #1f1a17;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Helvetica Neue', sans-serif;
}

.kitchen-app {
  width: 100%;
  max-width: 480px;
  min-height: 100dvh;
  background: #faf7f2;
  display: flex;
  flex-direction: column;
  position: relative;
  box-shadow: 0 0 40px rgba(31, 26, 23, 0.08);
  padding-bottom: calc(5.5rem + env(safe-area-inset-bottom));
}

.k-header {
  position: sticky;
  top: 0;
  z-index: 30;
  background: rgba(250, 247, 242, 0.94);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  padding: calc(0.85rem + env(safe-area-inset-top)) 1rem 0.75rem;
  border-bottom: 1px solid rgba(31, 26, 23, 0.07);
}

.k-header-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.k-brand {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  min-width: 0;
}

.k-logo {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  background: linear-gradient(135deg, #d9532f, #f07b4f);
  color: #fff;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  box-shadow: 0 6px 14px rgba(217, 83, 47, 0.25);
}

.k-brand-copy {
  min-width: 0;
}

.k-brand-copy h1 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: #1f1a17;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.k-status-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.15rem;
}

.k-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.7rem;
  font-weight: 700;
  color: #15803d;
  background: #dcfce7;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
}

.k-status-pill .k-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #16a34a;
}

.k-status-pill.closed {
  color: #6b7280;
  background: #e5e7eb;
}

.k-status-pill.closed .k-dot {
  background: #9ca3af;
}

.k-dish-count {
  font-size: 0.72rem;
  color: #7b6f66;
}

.k-chef-pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.42rem 0.78rem;
  border-radius: 999px;
  border: 1px solid rgba(31, 26, 23, 0.12);
  background: #fff;
  color: #4b4039;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
}

.k-chef-pill.active {
  background: #1f1a17;
  color: #fff;
  border-color: #1f1a17;
}

.k-badge {
  font-style: normal;
  background: #d9532f;
  color: #fff;
  font-size: 0.65rem;
  padding: 0 0.35rem;
  border-radius: 999px;
  line-height: 1.4;
}

.k-notice {
  margin: 0.65rem 0 0;
  padding: 0.45rem 0.7rem;
  border-radius: 10px;
  background: #fff3eb;
  color: #9b3d1e;
  font-size: 0.76rem;
  line-height: 1.45;
}

.k-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.4rem;
  margin-top: 0.7rem;
  background: rgba(31, 26, 23, 0.06);
  padding: 0.22rem;
  border-radius: 12px;
}

.k-tab {
  border: none;
  background: transparent;
  padding: 0.48rem;
  border-radius: 10px;
  font-size: 0.84rem;
  font-weight: 700;
  color: #6c6058;
  cursor: pointer;
}

.k-tab.active {
  background: #fff;
  color: #1f1a17;
  box-shadow: 0 2px 6px rgba(31, 26, 23, 0.08);
}

.k-quick-strip {
  display: flex;
  gap: 0.5rem;
  padding: 0.75rem 0.9rem 0.55rem;
  overflow-x: auto;
}

.k-fun-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.85rem;
  border-radius: 999px;
  border: 1px solid rgba(31, 26, 23, 0.08);
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.k-fun-chip.is-dice {
  background: #fff;
  color: #1f1a17;
}

.k-fun-chip.is-wish {
  background: #fff3eb;
  color: #c2410c;
  border-color: rgba(217, 83, 47, 0.2);
}

.k-split-board {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 0.5rem;
  padding: 0.25rem 0.75rem 0 0;
  align-items: start;
}

.k-cat-rail {
  position: sticky;
  top: 9.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding-left: 0.35rem;
}

.k-cat-btn {
  position: relative;
  text-align: left;
  border: none;
  background: transparent;
  padding: 0.7rem 0.55rem;
  border-radius: 10px;
  font-size: 0.78rem;
  font-weight: 600;
  color: #6c6058;
  cursor: pointer;
  line-height: 1.3;
}

.k-cat-btn.active {
  background: #fff;
  color: #d9532f;
  font-weight: 800;
  box-shadow: 0 2px 8px rgba(31, 26, 23, 0.05);
}

.k-cat-count {
  position: absolute;
  top: 4px;
  right: 4px;
  font-style: normal;
  background: #d9532f;
  color: #fff;
  font-size: 0.62rem;
  min-width: 15px;
  height: 15px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
}

.k-dish-feed {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding-bottom: 1rem;
}

.k-cat-group {
  scroll-margin-top: 9.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.k-cat-title {
  margin: 0.15rem 0 0;
  font-size: 0.84rem;
  font-weight: 800;
  color: #5c5048;
  padding-left: 0.2rem;
}

.k-dish-card {
  display: flex;
  gap: 0.75rem;
  background: #fff;
  border-radius: 16px;
  padding: 0.72rem;
  box-shadow: 0 2px 10px rgba(31, 26, 23, 0.04);
  border: 1px solid rgba(31, 26, 23, 0.05);
}

.k-dish-card.is-sold-out {
  opacity: 0.62;
}

.k-dish-thumb {
  position: relative;
  width: 84px;
  height: 84px;
  border-radius: 12px;
  background: linear-gradient(145deg, #fff5ec, #f7e6d6);
  display: grid;
  place-items: center;
  overflow: hidden;
  flex-shrink: 0;
}

.k-dish-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.k-dish-emoji {
  font-size: 2.25rem;
  line-height: 1;
}

.k-feat-badge {
  position: absolute;
  top: 5px;
  left: 5px;
  background: rgba(217, 83, 47, 0.92);
  color: #fff;
  font-size: 0.6rem;
  font-weight: 700;
  padding: 0.1rem 0.36rem;
  border-radius: 6px;
}

.k-sold-overlay {
  position: absolute;
  inset: 0;
  background: rgba(31, 26, 23, 0.56);
  color: #fff;
  font-size: 0.72rem;
  font-weight: 700;
  display: grid;
  place-items: center;
}

.k-dish-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.k-dish-head h3 {
  margin: 0;
  font-size: 0.94rem;
  font-weight: 800;
  color: #1f1a17;
  line-height: 1.3;
}

.k-dish-desc {
  margin: 0.22rem 0 0.35rem;
  font-size: 0.74rem;
  line-height: 1.4;
  color: #7b6f66;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.k-dish-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-bottom: 0.45rem;
}

.k-tag,
.k-spice-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  font-size: 0.64rem;
  font-weight: 600;
  padding: 0.08rem 0.36rem;
  border-radius: 6px;
  background: #f5f0ea;
  color: #6c6058;
}

.k-spice-tag {
  background: #fee2e2;
  color: #dc2626;
}

.k-dish-foot {
  margin-top: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.k-meta {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  font-size: 0.68rem;
  color: #9c8f85;
}

.k-stepper {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.k-step-btn {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: none;
  display: grid;
  place-items: center;
  cursor: pointer;
}

.k-step-btn.plus {
  background: #d9532f;
  color: #fff;
}

.k-step-btn.plus:disabled {
  background: #d6cfc9;
  cursor: not-allowed;
}

.k-step-btn.minus {
  background: #f3ece4;
  color: #1f1a17;
}

.k-step-qty {
  font-size: 0.84rem;
  font-weight: 800;
  min-width: 14px;
  text-align: center;
}

.k-cart-bar-wrap {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(0.85rem + env(safe-area-inset-bottom));
  width: calc(100% - 1.5rem);
  max-width: 452px;
  z-index: 40;
}

.k-cart-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  background: #1f1a17;
  color: #fff;
  border-radius: 999px;
  padding: 0.42rem 0.45rem 0.42rem 0.85rem;
  box-shadow: 0 12px 28px rgba(31, 26, 23, 0.28);
}

.k-cart-bar.empty {
  background: rgba(31, 26, 23, 0.88);
}

.k-cart-info {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: inherit;
  display: flex;
  align-items: center;
  gap: 0.65rem;
  text-align: left;
  cursor: pointer;
  padding: 0;
}

.k-bag-icon {
  position: relative;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.12);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.k-bag-badge {
  position: absolute;
  top: -3px;
  right: -4px;
  font-style: normal;
  background: #d9532f;
  color: #fff;
  font-size: 0.65rem;
  font-weight: 800;
  min-width: 17px;
  height: 17px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  padding: 0 4px;
}

.k-cart-summary {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.k-cart-summary strong {
  font-size: 0.86rem;
  font-weight: 700;
}

.k-cart-summary small {
  font-size: 0.69rem;
  color: rgba(255, 255, 255, 0.72);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.k-checkout-cta {
  border: none;
  background: #d9532f;
  color: #fff;
  font-size: 0.84rem;
  font-weight: 800;
  padding: 0.66rem 1.15rem;
  border-radius: 999px;
  cursor: pointer;
  flex-shrink: 0;
}

.k-checkout-cta:disabled {
  background: rgba(255, 255, 255, 0.16);
  color: rgba(255, 255, 255, 0.55);
  cursor: not-allowed;
}

.k-orders-view,
.k-chef-view {
  padding: 0.9rem 1rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.k-section-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.k-section-bar h2 {
  margin: 0;
  font-size: 0.96rem;
  font-weight: 800;
}

.k-ghost-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  border: 1px solid rgba(31, 26, 23, 0.12);
  background: #fff;
  color: #1f1a17;
  padding: 0.38rem 0.75rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
}

.k-order-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.k-order-card {
  background: #fff;
  border-radius: 16px;
  padding: 0.9rem;
  border: 1px solid rgba(31, 26, 23, 0.06);
  box-shadow: 0 2px 10px rgba(31, 26, 23, 0.04);
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.k-order-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem;
}

.k-order-top strong {
  display: block;
  font-size: 0.95rem;
  font-weight: 800;
}

.k-order-time {
  font-size: 0.72rem;
  color: #8b7e75;
}

.k-order-badges {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.k-bark-ok {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  font-size: 0.68rem;
  font-weight: 700;
  color: #047857;
  background: #ecfdf5;
  padding: 0.14rem 0.42rem;
  border-radius: 999px;
}

.k-order-status {
  font-size: 0.72rem;
  font-weight: 800;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
}

.k-order-status.st-pending {
  background: #fff3eb;
  color: #c2410c;
}

.k-order-status.st-cooking {
  background: #fef3c7;
  color: #b45309;
}

.k-order-status.st-done {
  background: #dcfce7;
  color: #15803d;
}

.k-order-status.st-cancel {
  background: #f3f4f6;
  color: #6b7280;
}

.k-order-items {
  list-style: none;
  margin: 0;
  padding: 0.5rem 0.65rem;
  background: #faf7f2;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.k-order-items li {
  display: flex;
  justify-content: space-between;
  font-size: 0.82rem;
  gap: 0.5rem;
}

.k-order-items li em {
  font-style: normal;
  color: #8b7e75;
  font-size: 0.75rem;
}

.k-wish-line {
  color: #c2410c;
  font-weight: 700;
}

.k-order-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.k-order-tags span {
  font-size: 0.68rem;
  background: #f5f0ea;
  color: #5c5048;
  padding: 0.14rem 0.48rem;
  border-radius: 999px;
}

.k-order-remark {
  margin: 0;
  font-size: 0.78rem;
  color: #5c5048;
}

.k-order-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 0.3rem;
  border-top: 1px dashed rgba(31, 26, 23, 0.08);
}

.k-order-no {
  font-size: 0.72rem;
  color: #9c8f85;
}

.k-reorder-btn {
  border: 1px solid rgba(217, 83, 47, 0.3);
  background: #fff5f1;
  color: #d9532f;
  font-size: 0.74rem;
  font-weight: 700;
  padding: 0.28rem 0.72rem;
  border-radius: 999px;
  cursor: pointer;
}

.k-chef-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.35rem;
  background: rgba(31, 26, 23, 0.06);
  padding: 0.22rem;
  border-radius: 12px;
}

.k-chef-tabs button {
  border: none;
  background: transparent;
  padding: 0.5rem 0.35rem;
  border-radius: 9px;
  font-size: 0.78rem;
  font-weight: 700;
  color: #6c6058;
  cursor: pointer;
}

.k-chef-tabs button.active {
  background: #fff;
  color: #1f1a17;
  box-shadow: 0 2px 6px rgba(31, 26, 23, 0.08);
}

.k-chef-section {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.k-chef-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  padding-top: 0.25rem;
}

.k-act-btn {
  border: none;
  border-radius: 10px;
  padding: 0.45rem 0.85rem;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.k-act-btn.primary {
  background: #d9532f;
  color: #fff;
}

.k-act-btn.success {
  background: #16a34a;
  color: #fff;
}

.k-act-btn.muted {
  background: #f3ece4;
  color: #5c5048;
}

.k-chef-dish-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.k-chef-dish-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  background: #fff;
  border-radius: 14px;
  padding: 0.65rem;
  border: 1px solid rgba(31, 26, 23, 0.06);
}

.k-chef-dish-cover {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: #fff3eb;
  display: grid;
  place-items: center;
  overflow: hidden;
  flex-shrink: 0;
  font-size: 1.4rem;
}

.k-chef-dish-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.k-chef-dish-info {
  flex: 1;
  min-width: 0;
}

.k-cd-title {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.k-cd-title strong {
  font-size: 0.86rem;
}

.k-cd-cat {
  font-size: 0.66rem;
  background: #f5f0ea;
  color: #6c6058;
  padding: 0.08rem 0.36rem;
  border-radius: 6px;
}

.k-cd-sold {
  font-size: 0.66rem;
  background: #fee2e2;
  color: #dc2626;
  padding: 0.08rem 0.36rem;
  border-radius: 6px;
}

.k-chef-dish-info small {
  display: block;
  font-size: 0.72rem;
  color: #8b7e75;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.k-chef-dish-ops {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.k-mini-op {
  border: 1px solid rgba(31, 26, 23, 0.14);
  background: #fff;
  border-radius: 8px;
  padding: 0.28rem 0.5rem;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}

.k-mini-icon {
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 8px;
  background: #f5f0ea;
  color: #4b4039;
  display: grid;
  place-items: center;
  cursor: pointer;
}

.k-mini-icon.danger {
  color: #dc2626;
  background: #fef2f2;
}

.k-settings-card {
  background: #fff;
  border-radius: 16px;
  padding: 0.95rem;
  border: 1px solid rgba(31, 26, 23, 0.06);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.k-form-stack {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.k-field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.k-field span {
  font-size: 0.78rem;
  font-weight: 700;
  color: #4b4039;
}

.k-field input,
.k-field textarea,
.k-field select,
.k-wish-input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(31, 26, 23, 0.14);
  border-radius: 12px;
  padding: 0.6rem 0.78rem;
  font-size: 0.88rem;
  background: #faf7f2;
  color: #1f1a17;
  font-family: inherit;
}

.k-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.k-switch-row span {
  font-size: 0.8rem;
  font-weight: 700;
}

.k-toggle-pill {
  border: none;
  border-radius: 999px;
  padding: 0.42rem 0.88rem;
  font-size: 0.76rem;
  font-weight: 700;
  background: #e5e7eb;
  color: #4b5563;
  cursor: pointer;
}

.k-toggle-pill.on {
  background: #dcfce7;
  color: #15803d;
}

.k-bark-box {
  background: #fff8f3;
  border: 1px solid rgba(217, 83, 47, 0.18);
  border-radius: 14px;
  padding: 0.78rem;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.k-bark-tip {
  margin: 0;
  font-size: 0.73rem;
  line-height: 1.5;
  color: #6c6058;
}

.k-bark-tip code {
  background: rgba(31, 26, 23, 0.08);
  padding: 0.06rem 0.3rem;
  border-radius: 5px;
}

.k-lock-card {
  margin: 2rem 1rem;
  background: #fff;
  border-radius: 20px;
  padding: 1.8rem 1.25rem;
  text-align: center;
  box-shadow: 0 8px 24px rgba(31, 26, 23, 0.06);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
}

.k-lock-icon {
  width: 54px;
  height: 54px;
  border-radius: 16px;
  background: #fff3eb;
  color: #d9532f;
  display: grid;
  place-items: center;
}

.k-lock-card h2 {
  margin: 0;
  font-size: 1.12rem;
}

.k-lock-card p {
  margin: 0;
  font-size: 0.82rem;
  color: #7b6f66;
  line-height: 1.5;
}

.k-lock-form {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.k-key-field {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  border: 1px solid rgba(31, 26, 23, 0.14);
  border-radius: 12px;
  padding: 0.58rem 0.8rem;
  background: #faf7f2;
}

.k-key-field input {
  border: none;
  background: transparent;
  outline: none;
  flex: 1;
  font-size: 0.9rem;
}

.k-primary-btn {
  border: none;
  background: #d9532f;
  color: #fff;
  font-size: 0.9rem;
  font-weight: 800;
  padding: 0.72rem 1.2rem;
  border-radius: 14px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
}

.k-primary-btn.small {
  padding: 0.45rem 0.8rem;
  font-size: 0.76rem;
  border-radius: 999px;
}

.k-primary-btn.full {
  width: 100%;
}

.k-primary-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.k-link-btn {
  border: none;
  background: transparent;
  color: #8b7e75;
  font-size: 0.76rem;
  text-decoration: underline;
  cursor: pointer;
}

.k-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(31, 26, 23, 0.48);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.k-sheet {
  width: 100%;
  max-width: 480px;
  max-height: 86dvh;
  background: #fff;
  border-radius: 22px 22px 0 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding-bottom: env(safe-area-inset-bottom);
}

.k-sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.95rem 1rem 0.75rem;
  border-bottom: 1px solid rgba(31, 26, 23, 0.08);
}

.k-sheet-head h3 {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 800;
}

.k-sheet-head-ops {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.k-clear-btn {
  border: none;
  background: transparent;
  color: #8b7e75;
  font-size: 0.78rem;
  cursor: pointer;
}

.k-close-btn {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: none;
  background: #f5f0ea;
  color: #4b4039;
  display: grid;
  place-items: center;
  cursor: pointer;
}

.k-sheet-body {
  padding: 0.9rem 1rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.k-checkout-body {
  gap: 0.85rem;
}

.k-sheet-sub {
  margin: 0;
  font-size: 0.8rem;
  color: #7b6f66;
}

.k-sheet-foot {
  padding: 0.75rem 1rem 0.95rem;
  border-top: 1px solid rgba(31, 26, 23, 0.07);
  background: #fff;
}

.k-cart-item {
  background: #faf7f2;
  border-radius: 12px;
  padding: 0.65rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.k-ci-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.k-ci-note {
  border: 1px solid rgba(31, 26, 23, 0.1);
  border-radius: 8px;
  padding: 0.42rem 0.6rem;
  font-size: 0.78rem;
  background: #fff;
}

.k-chip-group {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.k-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  border: 1px solid rgba(31, 26, 23, 0.12);
  background: #faf7f2;
  color: #5c5048;
  border-radius: 999px;
  padding: 0.34rem 0.72rem;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
}

.k-chip.active {
  background: #fff3eb;
  border-color: #d9532f;
  color: #d9532f;
  font-weight: 700;
}

.k-receipt-modal {
  width: calc(100% - 2rem);
  max-width: 360px;
  margin: auto;
  background: #fff;
  border-radius: 22px;
  padding: 1.5rem 1.25rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
}

.k-receipt-icon {
  color: #16a34a;
}

.k-receipt-modal h3 {
  margin: 0;
  font-size: 1.1rem;
}

.k-receipt-no {
  margin: 0;
  font-size: 0.78rem;
  color: #8b7e75;
}

.k-receipt-items {
  width: 100%;
  background: #faf7f2;
  border-radius: 12px;
  padding: 0.7rem 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.32rem;
  font-size: 0.84rem;
}

.k-receipt-items > div {
  display: flex;
  justify-content: space-between;
}

.k-receipt-items > div.wish {
  color: #c2410c;
  font-weight: 700;
}

.k-receipt-tip {
  margin: 0;
  font-size: 0.76rem;
  color: #7b6f66;
}

.k-photo-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.k-photo-preview {
  font-size: 0.74rem;
  color: #15803d;
  font-weight: 700;
}

.k-emoji-picks {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.k-em-btn {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: 1px solid rgba(31, 26, 23, 0.1);
  background: #faf7f2;
  font-size: 1.15rem;
  cursor: pointer;
}

.k-em-btn.active {
  border-color: #d9532f;
  background: #fff3eb;
}

.k-two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.65rem;
}

.k-loading,
.k-center-box,
.k-empty-feed {
  padding: 2rem 1rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  text-align: center;
  color: #7b6f66;
  font-size: 0.85rem;
}

.k-skel-card {
  width: 100%;
  height: 92px;
  border-radius: 16px;
  background: linear-gradient(90deg, #f0eae1 25%, #f7f3ed 50%, #f0eae1 75%);
}

.spin {
  animation: k-spin 0.85s linear infinite;
}

.k-auto-sync-hint {
  display: block;
  font-size: 0.7rem;
  color: #9c8f85;
  margin-top: 0.1rem;
}

.k-chef-reply-bubble {
  background: #fff3eb;
  border-left: 3px solid #d9532f;
  padding: 0.45rem 0.65rem;
  border-radius: 8px;
  font-size: 0.8rem;
  color: #5c2a17;
  line-height: 1.45;
}

.k-feedback-bubble {
  background: #fdf2f8;
  border-left: 3px solid #db2777;
  padding: 0.45rem 0.65rem;
  border-radius: 8px;
  font-size: 0.8rem;
  color: #831843;
}

.k-fb-stars {
  display: flex;
  align-items: center;
  gap: 0.18rem;
  font-size: 0.72rem;
  font-weight: 700;
  margin-bottom: 0.2rem;
}

.k-fb-stars span {
  margin-left: 0.28rem;
}

.k-star-filled {
  color: #f59e0b;
  fill: #f59e0b;
}

.k-feedback-bubble p {
  margin: 0;
  line-height: 1.4;
}

.k-order-foot-ops {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.k-praise-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  border: none;
  background: linear-gradient(135deg, #ec4899, #d9532f);
  color: #fff;
  font-size: 0.74rem;
  font-weight: 700;
  padding: 0.3rem 0.75rem;
  border-radius: 999px;
  cursor: pointer;
}

.k-chef-reply-box {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding-top: 0.2rem;
}

.k-quick-reply-row {
  display: flex;
  gap: 0.32rem;
  overflow-x: auto;
  padding-bottom: 0.1rem;
}

.k-quick-reply-chip {
  border: 1px solid rgba(31, 26, 23, 0.1);
  background: #faf7f2;
  color: #5c5048;
  border-radius: 999px;
  padding: 0.22rem 0.6rem;
  font-size: 0.7rem;
  white-space: nowrap;
  cursor: pointer;
}

.k-reply-input-row {
  display: flex;
  gap: 0.4rem;
  align-items: center;
}

.k-reply-input-row input {
  flex: 1;
  min-width: 0;
  border: 1px solid rgba(31, 26, 23, 0.12);
  border-radius: 10px;
  padding: 0.44rem 0.65rem;
  font-size: 0.8rem;
  background: #faf7f2;
}

.k-send-reply-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.24rem;
  border: 1px solid rgba(217, 83, 47, 0.3);
  background: #fff5f1;
  color: #d9532f;
  border-radius: 10px;
  padding: 0.44rem 0.68rem;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
}

.k-bark-box.is-partner {
  background: #fefce8;
  border-color: rgba(234, 179, 8, 0.3);
}

.k-star-picker {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0;
}

.k-star-row {
  display: flex;
  gap: 0.45rem;
}

.k-star-btn {
  border: none;
  background: transparent;
  color: #d6cfc9;
  cursor: pointer;
  padding: 0.2rem;
}

.k-star-btn.active {
  color: #f59e0b;
}

.k-star-btn.active svg {
  fill: #f59e0b;
}

.k-star-caption {
  font-size: 0.8rem;
  font-weight: 700;
  color: #b45309;
}

.k-header-ops {
  display: flex;
  align-items: center;
  gap: 0.42rem;
  flex-shrink: 0;
}

.k-push-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  padding: 0.42rem 0.68rem;
  border-radius: 999px;
  border: 1px solid rgba(31, 26, 23, 0.12);
  background: #fff;
  color: #4b4039;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
}

.k-push-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #f59e0b;
}

.k-push-dot.ready {
  background: #16a34a;
}

.k-checkout-bark-banner {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  text-align: left;
  padding: 0.55rem 0.75rem;
  border-radius: 12px;
  border: 1px dashed rgba(217, 83, 47, 0.35);
  background: #fff7ed;
  color: #9a3412;
  font-size: 0.76rem;
  line-height: 1.4;
  cursor: pointer;
}

.k-checkout-bark-banner.configured {
  border-style: solid;
  border-color: rgba(22, 163, 74, 0.28);
  background: #f0fdf4;
  color: #166534;
}

.k-respond-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  border: 1px solid rgba(31, 26, 23, 0.14);
  background: #faf7f2;
  color: #4b4039;
  font-size: 0.74rem;
  font-weight: 700;
  padding: 0.28rem 0.65rem;
  border-radius: 999px;
  cursor: pointer;
}

.k-orders-respond-panel {
  margin-top: 0.35rem;
  padding-top: 0.55rem;
  border-top: 1px dashed rgba(31, 26, 23, 0.08);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

@keyframes k-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
