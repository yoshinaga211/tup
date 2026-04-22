// FAL AI 创作平台主JS文件

document.addEventListener('DOMContentLoaded', () => {
  // 全局变量
  let currentUser = null;
  let selectedMembershipType = null;
  let selectedBillingInterval = 'month';
  let imageHistory = [];
  let videoHistory = [];
  
  // 获取界面元素
  const imagePromptInput = document.getElementById('imagePrompt');
  const generateImageBtn = document.getElementById('generateImage');
  const imageResultDiv = document.getElementById('imageResult');
  const imageHistoryDiv = document.getElementById('imageHistory');
  const imageHistoryHomeDiv = document.getElementById('imageHistoryHome');
  
  const videoPromptInput = document.getElementById('videoPromptInput');
  const generateVideoBtn = document.getElementById('generateVideoBtn');
  const videoResultDiv = document.getElementById('videoResult');
  const videoHistoryDiv = document.getElementById('videoHistory');
  const videoHistoryHomeDiv = document.getElementById('videoHistoryHome');
  
  const navLinks = document.querySelectorAll('.nav-link[data-tab]');
  const tabContents = document.querySelectorAll('.tab-content');
  
  const loginError = document.getElementById('loginError');
  const errorMessage = document.getElementById('error-message');
  const loadingEl = document.getElementById('loading');
  
  const userInfoSection = document.getElementById('userInfoSection');
  const userAvatar = document.getElementById('userAvatar');
  const usernameEl = document.getElementById('username');
  const userMembership = document.getElementById('userMembership');
  const userCredits = document.getElementById('userCredits');
  
  const membershipNavLink = document.getElementById('membershipNavLink');
  const logoutLink = document.getElementById('logoutLink');
  
  // 初始化应用
  const initApp = async () => {
    // 强制隐藏任何可能存在的全局加载遮罩
    if (loadingEl) {
      loadingEl.style.cssText = 'display: none !important; z-index: 9999;';
    }
    
    // 检查用户是否已登录
    await fetchUserInfo();
    await handlePaymentReturn();
    
    // 加载历史记录
    loadHistory();
    
    // 渲染历史记录
    displayImageHistory();
    displayVideoHistory();
    
    // 检查登录后重定向
    checkLoginRedirect();
    
    // 设置事件监听器
    setupEventListeners();
    
    // 选项面板初始化
    initOptionsPanels();
  };
  
  // 获取用户信息
  const fetchUserInfo = async () => {
    try {
      const response = await fetch('/auth/user');
      const userData = await response.json();
      
      if (userData.isAuthenticated && userData.user) {
        currentUser = userData.user;
        updateUIAfterAuth();
      } else {
        userInfoSection.classList.add('d-none');
        logoutLink.classList.add('d-none');
        const sidebarLoginBtn = document.getElementById('sidebarLoginBtn');
        if (sidebarLoginBtn) sidebarLoginBtn.classList.remove('d-none');
      }
    } catch (error) {
      console.error('获取用户信息失败:', error);
    }
  };
  
  // 登录后更新UI
  const updateUIAfterAuth = () => {
    if (!currentUser) return;
    
    userInfoSection.classList.remove('d-none');
    logoutLink.classList.remove('d-none');
    const sidebarLoginBtn = document.getElementById('sidebarLoginBtn');
    if (sidebarLoginBtn) sidebarLoginBtn.classList.add('d-none');
    
    const displayName = currentUser.name || currentUser.username || '用户';
    usernameEl.textContent = displayName;
    userAvatar.innerHTML = displayName.substring(0, 1).toUpperCase();
    
    const membershipMap = {
      free: '免费',
      pro: '专业版',
      ultimate: '终极版',
      basic: '基本版',
      premium: '高级版',
      专业版: '专业版',
      终极版: '终极版',
      基本版: '基本版',
      高级版: '高级版'
    };
    userMembership.innerHTML = membershipMap[currentUser.membershipType] || currentUser.membershipType || '免费';
    userCredits.textContent = currentUser.credits || 0;
  };
  
  // 加载历史记录
  const loadHistory = () => {
    try {
      const savedImageHistory = localStorage.getItem('imageHistory');
      if (savedImageHistory) imageHistory = JSON.parse(savedImageHistory);
      
      const savedVideoHistory = localStorage.getItem('videoHistory');
      if (savedVideoHistory) videoHistory = JSON.parse(savedVideoHistory);
    } catch (error) {
      console.error('加载历史记录失败:', error);
    }
  };

  // 渲染图片历史记录
  const displayImageHistory = () => {
    const emptyHtml = '<div class="col-12 text-center text-muted py-4"><i class="bi bi-folder me-2"></i>暂无历史记录</div>';
    const html = imageHistory.length === 0
      ? emptyHtml
      : imageHistory.map(item => `
      <div class="col-6 col-md-4 col-lg-3">
        <div class="card h-100 border-0 shadow-sm history-card">
          <img src="${item.imageUrl}" class="card-img-top history-img" alt="${item.prompt}" onclick="window.open('${item.imageUrl}', '_blank')">
          <div class="card-body p-2">
            <p class="card-text small text-truncate mb-0" title="${item.prompt}">${item.prompt}</p>
          </div>
        </div>
      </div>
    `).join('');
    
    if (imageHistoryDiv) imageHistoryDiv.innerHTML = html;
    if (imageHistoryHomeDiv) imageHistoryHomeDiv.innerHTML = html;
  };

  // 渲染视频历史记录
  const displayVideoHistory = () => {
    const emptyHtml = '<div class="col-12 text-center text-muted py-4"><i class="bi bi-folder me-2"></i>暂无历史记录</div>';
    const html = videoHistory.length === 0
      ? emptyHtml
      : videoHistory.map(item => `
      <div class="col-6 col-md-4 col-lg-3">
        <div class="card h-100 border-0 shadow-sm history-card">
          <video src="${item.videoUrl}" class="card-img-top history-img" muted onmouseover="this.play()" onmouseout="this.pause()"></video>
          <div class="card-body p-2">
            <p class="card-text small text-truncate mb-0" title="${item.prompt}">${item.prompt}</p>
          </div>
        </div>
      </div>
    `).join('');
    
    if (videoHistoryDiv) videoHistoryDiv.innerHTML = html;
    if (videoHistoryHomeDiv) videoHistoryHomeDiv.innerHTML = html;
  };
  
  // 文生图功能
  const generateImage = async () => {
    const prompt = imagePromptInput.value.trim();
    if (!prompt) {
      showMessage('请输入图片描述', 'warning');
      return;
    }
    
    // 显示加载状态
    generateImageBtn.disabled = true;
    generateImageBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>生成中...';
    
    // 结果区域显示骨架屏或加载提示
    imageResultDiv.innerHTML = `
      <div class="col-12 text-center py-5">
        <div class="spinner-border text-primary mb-3" style="width: 3rem; height: 3rem;" role="status"></div>
        <p class="text-muted">AI 正在为您构思图像...</p>
      </div>
    `;
    imageResultDiv.className = 'row p-4 rounded bg-light mb-4 d-flex align-items-center justify-content-center';
    
    try {
      const response = await fetch('/api/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt,
          image_size: document.getElementById('imageSize')?.value || '1024x1024',
          num_images: parseInt(document.getElementById('numImages')?.value || '1'),
          guidance_scale: parseFloat(document.getElementById('guidanceScale')?.value || '7.5'),
          steps: parseInt(document.getElementById('steps')?.value || '20'),
          negative_prompt: document.getElementById('negativePrompt')?.value || ''
        }),
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '生成失败');
      }
      
      const result = await response.json();
      displayImageResult(result);
      addToImageHistory(result);
      
    } catch (error) {
      console.error('生成图片失败:', error);
      showMessage('生成失败: ' + error.message, 'danger');
      imageResultDiv.innerHTML = `<div class="col-12 text-center py-5 text-danger"><i class="bi bi-exclamation-circle fs-1 mb-3"></i><p>${error.message}</p></div>`;
    } finally {
      generateImageBtn.disabled = false;
      generateImageBtn.innerHTML = '<i class="bi bi-magic me-1"></i>生成图片';
    }
  };
  
  // 显示图片结果
  const displayImageResult = (result) => {
    console.log('displayImageResult: 接收到的结果', result);
    
    // 清除内容并重置布局
    imageResultDiv.innerHTML = '';
    imageResultDiv.className = 'row p-2 rounded bg-light mb-4';
    imageResultDiv.style.minHeight = '300px';
    
    if (result.images && result.images.length > 0) {
      console.log('displayImageResult: 找到图片数组', result.images);
      result.images.forEach(imageUrl => {
        console.log('displayImageResult: 处理图片URL', imageUrl);
        const imgContainer = document.createElement('div');
        imgContainer.className = 'col-md-12 mb-3 text-center';
        
        const imgCard = document.createElement('div');
        imgCard.className = 'card border-0 shadow-sm overflow-hidden';
        
        const img = document.createElement('img');
        img.src = imageUrl;
        img.className = 'img-fluid rounded';
        img.alt = result.originalPrompt || '生成的图片';
        img.style.maxHeight = '600px';
        img.style.objectFit = 'contain';
        img.style.cursor = 'pointer';
        img.onclick = () => window.open(imageUrl, '_blank');
        
        img.onerror = () => {
          console.error('图片加载失败:', imageUrl);
          img.src = '/examples/images/fantasy_landscape.jpg';
        };
        
        const cardBody = document.createElement('div');
        cardBody.className = 'p-3 bg-white text-start';
        
        const isBackup = result.usingFallback || (result.message && result.message.includes('备用'));
        
        const promptText = document.createElement('p');
        promptText.className = 'card-text text-muted small mb-0';
        promptText.innerHTML = `<strong>提示词:</strong> ${result.originalPrompt || '无描述'}`;
        
        if (isBackup) {
          const fallbackBadge = document.createElement('span');
          fallbackBadge.className = 'badge bg-warning text-dark ms-2';
          fallbackBadge.innerHTML = '<i class="bi bi-exclamation-triangle me-1"></i>备用图像';
          promptText.appendChild(fallbackBadge);
        } else {
          const successBadge = document.createElement('span');
          successBadge.className = 'badge bg-success ms-2';
          successBadge.innerHTML = '<i class="bi bi-check-circle me-1"></i>生成成功';
          promptText.appendChild(successBadge);
        }
        
        cardBody.appendChild(promptText);
        imgCard.appendChild(img);
        imgCard.appendChild(cardBody);
        imgContainer.appendChild(imgCard);
        imageResultDiv.appendChild(imgContainer);
        console.log('displayImageResult: 图片元素已添加到DOM');
      });
    } else {
      console.log('displayImageResult: 未找到图片，显示“未生成图片”提示');
      imageResultDiv.className = 'd-flex flex-column align-items-center justify-content-center p-4 rounded bg-light mb-4';
      imageResultDiv.innerHTML = `
        <div class="text-center text-muted">
          <i class="bi bi-image fs-1 d-block mb-3 text-secondary opacity-50"></i>
          <p>未生成图片</p>
        </div>
      `;
    }
  };
  
  // 添加到图片历史记录
  const addToImageHistory = (result) => {
    if (result.images && result.images.length > 0) {
      const historyItem = {
        id: Date.now(),
        prompt: result.originalPrompt,
        imageUrl: result.images[0],
        timestamp: new Date().toISOString()
      };
      imageHistory.unshift(historyItem);
      if (imageHistory.length > 50) imageHistory = imageHistory.slice(0, 50);
      localStorage.setItem('imageHistory', JSON.stringify(imageHistory));
      displayImageHistory();
    }
  };

  // 文生视频功能
  const generateVideo = async () => {
    const prompt = videoPromptInput.value.trim();
    if (!prompt) {
      showMessage('请输入视频描述', 'warning');
      return;
    }
    
    generateVideoBtn.disabled = true;
    generateVideoBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>生成中...';
    
    videoResultDiv.innerHTML = `
      <div class="col-12 text-center py-5">
        <div class="spinner-border text-primary mb-3" style="width: 3rem; height: 3rem;" role="status"></div>
        <p class="text-muted">AI 正在为您制作视频，请耐心等待（约30-60秒）...</p>
      </div>
    `;
    
    try {
      const response = await fetch('/api/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt,
          duration: document.getElementById('videoDuration')?.value || '5',
          aspect_ratio: document.getElementById('aspectRatio')?.value || '16:9'
        }),
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || '视频生成失败');
      }
      
      const result = await response.json();
      displayVideoResult(result);
      addToVideoHistory(result);
      
    } catch (error) {
      console.error('生成视频失败:', error);
      showMessage('生成失败: ' + error.message, 'danger');
      videoResultDiv.innerHTML = `<div class="col-12 text-center py-5 text-danger"><i class="bi bi-exclamation-circle fs-1 mb-3"></i><p>${error.message}</p></div>`;
    } finally {
      generateVideoBtn.disabled = false;
      generateVideoBtn.innerHTML = '<i class="bi bi-camera-video me-1"></i>生成视频';
    }
  };

  const displayVideoResult = (result) => {
    videoResultDiv.innerHTML = `
      <div class="col-12 text-center">
        <div class="card border-0 shadow-sm overflow-hidden">
          <video src="${result.videoUrl}" controls autoplay loop class="img-fluid rounded" style="max-height: 500px;"></video>
          <div class="p-3 bg-white text-start">
            <p class="card-text small text-muted mb-0"><strong>提示词:</strong> ${result.originalPrompt || '无描述'}</p>
          </div>
        </div>
      </div>
    `;
  };

  const addToVideoHistory = (result) => {
    if (result.videoUrl) {
      const historyItem = {
        id: Date.now(),
        prompt: result.originalPrompt,
        videoUrl: result.videoUrl,
        timestamp: new Date().toISOString()
      };
      videoHistory.unshift(historyItem);
      if (videoHistory.length > 20) videoHistory = videoHistory.slice(0, 20);
      localStorage.setItem('videoHistory', JSON.stringify(videoHistory));
      displayVideoHistory();
    }
  };
  
  // 设置事件监听器
  const setupEventListeners = () => {
    // 文生图
    if (generateImageBtn) generateImageBtn.addEventListener('click', generateImage);
    if (imagePromptInput) imagePromptInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') generateImage(); });
    
    // 文生视频
    if (generateVideoBtn) generateVideoBtn.addEventListener('click', generateVideo);
    if (videoPromptInput) videoPromptInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') generateVideo(); });

    // 清空历史
    const clearImageHistoryBtn = document.getElementById('clearImageHistoryBtn');
    const clearImageHistoryBtnHome = document.getElementById('clearImageHistoryBtnHome');
    if (clearImageHistoryBtn) clearImageHistoryBtn.addEventListener('click', () => {
      if (confirm('确定要清空所有图片历史记录吗？')) {
        imageHistory = [];
        localStorage.removeItem('imageHistory');
        displayImageHistory();
      }
    });
    if (clearImageHistoryBtnHome) clearImageHistoryBtnHome.addEventListener('click', () => {
      if (confirm('确定要清空所有图片历史记录吗？')) {
        imageHistory = [];
        localStorage.removeItem('imageHistory');
        displayImageHistory();
      }
    });

    const clearVideoHistoryBtn = document.getElementById('clearVideoHistoryBtn');
    const clearVideoHistoryBtnHome = document.getElementById('clearVideoHistoryBtnHome');
    if (clearVideoHistoryBtn) clearVideoHistoryBtn.addEventListener('click', () => {
      if (confirm('确定要清空所有视频历史记录吗？')) {
        videoHistory = [];
        localStorage.removeItem('videoHistory');
        displayVideoHistory();
      }
    });
    if (clearVideoHistoryBtnHome) clearVideoHistoryBtnHome.addEventListener('click', () => {
      if (confirm('确定要清空所有视频历史记录吗？')) {
        videoHistory = [];
        localStorage.removeItem('videoHistory');
        displayVideoHistory();
      }
    });

    // 标签页切换
    navLinks.forEach(link => {
      link.addEventListener('click', e => {
        e.preventDefault();
        navLinks.forEach(l => l.classList.remove('active'));
        tabContents.forEach(t => t.classList.remove('active'));
        link.classList.add('active');
        const tabId = link.getAttribute('data-tab');
        document.getElementById(tabId).classList.add('active');
      });
    });
    
    // 登出
    if (logoutLink) {
      logoutLink.addEventListener('click', async (e) => {
        e.preventDefault();
        await fetch('/auth/logout');
        currentUser = null;
        window.location.href = '/auth/login';
      });
    }
    
    // 会员升级
    const upgradeButtons = document.querySelectorAll('.upgrade-btn');
    upgradeButtons.forEach(button => {
      button.addEventListener('click', async () => {
        const membershipType = button.getAttribute('data-membership');
        const billingInterval = button.getAttribute('data-interval') || selectedBillingInterval;
        if (!currentUser) {
          showMessage('请先登录后再进行会员升级', 'warning');
          sessionStorage.setItem('redirectAfterLogin', 'membership-tab');
          const loginModal = new bootstrap.Modal(document.getElementById('loginModal'));
          loginModal.show();
          return;
        }
        
        selectedMembershipType = membershipType;
        selectedBillingInterval = billingInterval;
        try {
          const response = await fetch('/api/create-checkout-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ membershipType, billingInterval }),
          });
          const paymentData = await response.json();
          if (paymentData.url) {
            window.location.href = paymentData.url;
            return;
          }
          throw new Error(paymentData.error || '创建支付会话失败');
        } catch (error) {
          showMessage('失败: ' + error.message, 'danger');
        }
      });
    });

    const billingMonthlyBtn = document.getElementById('billingMonthlyBtn');
    const billingYearlyBtn = document.getElementById('billingYearlyBtn');
    const updateBillingUI = (interval) => {
      selectedBillingInterval = interval;
      if (billingMonthlyBtn && billingYearlyBtn) {
        billingMonthlyBtn.classList.toggle('btn-primary', interval === 'month');
        billingMonthlyBtn.classList.toggle('btn-outline-primary', interval !== 'month');
        billingYearlyBtn.classList.toggle('btn-primary', interval === 'year');
        billingYearlyBtn.classList.toggle('btn-outline-primary', interval !== 'year');
      }
      document.querySelectorAll('.price-value').forEach(el => {
        const price = interval === 'year' ? el.getAttribute('data-price-year') : el.getAttribute('data-price-month');
        if (price) el.textContent = `$${price}`;
      });
      document.querySelectorAll('.price-period-text').forEach(el => {
        const text = interval === 'year' ? el.getAttribute('data-period-year') : el.getAttribute('data-period-month');
        if (text) el.textContent = text;
      });
      document.querySelectorAll('.price-billing-note').forEach(el => {
        const note = interval === 'year' ? el.getAttribute('data-note-year') : el.getAttribute('data-note-month');
        if (note) el.textContent = note;
      });
      document.querySelectorAll('.upgrade-btn[data-membership]').forEach(btn => {
        btn.setAttribute('data-interval', interval);
      });
    };

    if (billingMonthlyBtn) billingMonthlyBtn.addEventListener('click', () => updateBillingUI('month'));
    if (billingYearlyBtn) billingYearlyBtn.addEventListener('click', () => updateBillingUI('year'));
    updateBillingUI(selectedBillingInterval);
  };

  const initOptionsPanels = () => {
    // 滑块值同步
    const sliders = ['guidanceScale', 'cfgScale', 'steps'];
    sliders.forEach(id => {
      const slider = document.getElementById(id);
      const display = document.getElementById(id + 'Value');
      if (slider && display) {
        slider.addEventListener('input', (e) => { display.textContent = e.target.value; });
      }
    });

    // 选项面板切换
    const togglePanel = (btnId, panelId) => {
      const btn = document.getElementById(btnId);
      const panel = document.getElementById(panelId);
      if (btn && panel) {
        btn.addEventListener('click', () => {
          const isHidden = panel.style.display === 'none';
          panel.style.display = isHidden ? 'block' : 'none';
          btn.innerHTML = isHidden ? '<i class="bi bi-chevron-up"></i>' : '<i class="bi bi-chevron-down"></i>';
        });
      }
    };
    togglePanel('toggleImageOptions', 'imageOptionsPanel');
    togglePanel('toggleVideoOptions', 'videoOptionsPanel');

    // 种子值开关
    const useCustomSeed = document.getElementById('useCustomSeed');
    const seedValueGroup = document.getElementById('seedValueGroup');
    if (useCustomSeed && seedValueGroup) {
      useCustomSeed.addEventListener('change', function() {
        seedValueGroup.style.display = this.checked ? 'block' : 'none';
      });
    }
  };
  
  const activateTab = (tabId) => {
    const tabLink = document.querySelector(`[data-tab="${tabId}"]`);
    if (tabLink) tabLink.click();
  };

  // 显示支付确认
  const handlePaymentReturn = async () => {
    const params = new URLSearchParams(window.location.search);
    const paymentState = params.get('payment');
    const sessionId = params.get('session_id');
    const tabParam = params.get('tab');

    if (paymentState === 'cancelled') {
      showMessage('已取消支付', 'warning');
      if (tabParam) activateTab(tabParam);
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }

    if (paymentState === 'success' && sessionId) {
      try {
        const response = await fetch('/api/checkout-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId }),
        });
        const result = await response.json();
        if (result.user) {
          currentUser = result.user;
          updateUIAfterAuth();
          showMessage('升级成功！', 'success');
          if (tabParam) activateTab(tabParam);
        } else {
          showMessage(result.error || '支付验证失败', 'danger');
        }
      } catch (error) {
        showMessage('支付验证失败: ' + error.message, 'danger');
      } finally {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }
  };
  
  // 检查登录后重定向
  const checkLoginRedirect = () => {
    if (!currentUser) return;
    const redirectTab = sessionStorage.getItem('redirectAfterLogin');
    if (redirectTab) {
      sessionStorage.removeItem('redirectAfterLogin');
      const tabLink = document.querySelector(`[data-tab="${redirectTab}"]`);
      if (tabLink) tabLink.click();
    }
  };
  
  // 显示提示消息
  const showMessage = (message, type = 'success') => {
    const messageEl = document.createElement('div');
    messageEl.className = `alert alert-${type} position-fixed bottom-0 start-50 translate-middle-x mb-4 px-4 py-3`;
    messageEl.innerHTML = message;
    messageEl.style.cssText = 'border-radius:30px; box-shadow:0 5px 15px rgba(0,0,0,0.1); z-index:1050;';
    document.body.appendChild(messageEl);
    setTimeout(() => {
      messageEl.style.opacity = '0';
      messageEl.style.transition = 'opacity 0.5s';
      setTimeout(() => { if (messageEl.parentNode) document.body.removeChild(messageEl); }, 500);
    }, 3000);
  };
  
  // 初始化应用
  initApp();
}); 
